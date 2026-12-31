import { useCallback, useLayoutEffect, useEffect, useState } from 'react'
import { makeId } from '../lib/id'
import { currentPicaPicaRound } from '../lib/picaPica'
import type { ActiveMatch, AppState, Pairing, ScoreEvent, TournamentContext } from '../types'
import { TARGET_SCORE } from '../types'
import { useSyncQueue } from './useSyncQueue'

function elapsedSeconds(startedAt: string): number {
  return Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 1000))
}

// Deshace el último punto sumado a mano a ese equipo: baja en 1 el delta del
// evento más reciente (o lo saca entero si era de 1), nunca el de otro
// equipo ni uno más viejo. Mantiene el invariante de que sumar los deltas de
// un equipo en scoreEvents da exactamente su score actual.
function undoLastPointFor(events: ScoreEvent[], team: 'A' | 'B'): ScoreEvent[] {
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].team !== team) continue
    if (events[i].delta > 1) {
      return events.map((e, idx) => (idx === i ? { ...e, delta: e.delta - 1 } : e))
    }
    return events.filter((_, idx) => idx !== i)
  }
  return events
}

function buildFreshMatch(base: {
  teamAName: string
  teamBName: string
  teamAPlayerIds: string[]
  teamBPlayerIds: string[]
  teamAPlayerNames: string[]
  teamBPlayerNames: string[]
  pairings: Pairing[]
  manoTeam: 'A' | 'B'
  tournamentContext?: TournamentContext
  recordedByUserId?: string
}): ActiveMatch {
  return {
    ...base,
    id: makeId(),
    scoreA: 0,
    scoreB: 0,
    status: 'playing',
    inPicaPica: false,
    picaPicaDuels: [],
    picaPicaTotalA: 0,
    picaPicaTotalB: 0,
    picaPicaRounds: 0,
    picaPicaRoundsHistory: [],
    scoreEvents: [],
    startedAt: new Date().toISOString(),
  }
}

const STORAGE_KEY = 'la-mesa-truco-state-v2'

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { activeMatch: null }
    const parsed = JSON.parse(raw) as AppState
    return { activeMatch: parsed.activeMatch ?? null }
  } catch {
    return { activeMatch: null }
  }
}

// Al llegar a TARGET_SCORE no se termina solo: pasa a "confirming" para que
// MatchLive muestre el cartel de "¿partido terminado?" y haga falta
// confirmFinish() (o, si se tocaron mal los botones, backToScoreboard())
// antes de cerrarlo de verdad. finishedAt se pone recién en confirmFinish,
// no acá: la duración del partido cuenta hasta que se confirma de verdad.
function confirmIfNeeded(match: ActiveMatch): ActiveMatch {
  const shouldConfirm = match.status === 'playing' && (match.scoreA >= TARGET_SCORE || match.scoreB >= TARGET_SCORE)
  if (!shouldConfirm) return match
  return { ...match, status: 'confirming' }
}

// Hay un partido empezado y sin cerrar en este celular: no hay que cambiarlo
// de grupo solo, porque se guardaría en el grupo equivocado.
export function hasMatchInProgress(): boolean {
  const match = loadState().activeMatch
  return match !== null && match.status !== 'finished'
}

export function useAppState(currentUserId?: string) {
  const [state, setState] = useState<AppState>(() => loadState())
  const { enqueue, pendingIds, savedByLocalId } = useSyncQueue()

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  // En cuanto un partido queda "finished" se manda a la cola de sincronización
  // (funciona con o sin señal: si falla, useSyncQueue lo reintenta solo). El
  // enqueue de acá adentro es idempotente por id, así que no importa si este
  // efecto se dispara de nuevo para el mismo partido ya terminado. Una vez
  // confirmado (m.saved) no se manda más: si no, abrir la app en el resumen
  // de un partido que el admin ya borró lo volvía a crear.
  // useLayoutEffect (no useEffect) para que "isSyncPending" ya sea correcto
  // en el primer pintado tras terminar el partido, en vez de arrancar en
  // false por un frame hasta que el efecto encole y actualice pendingIds.
  useLayoutEffect(() => {
    const m = state.activeMatch
    if (!m || m.status !== 'finished' || m.saved) return
    const winner = m.scoreA >= TARGET_SCORE ? 'A' : 'B'
    const durationSeconds = m.finishedAt
      ? Math.max(0, Math.round((new Date(m.finishedAt).getTime() - new Date(m.startedAt).getTime()) / 1000))
      : undefined
    const tournamentFields = m.tournamentContext
      ? {
          tournamentId: m.tournamentContext.tournamentId,
          tournamentRound: m.tournamentContext.roundIndex,
          tournamentIndex: m.tournamentContext.fixtureIndex,
          tournamentWinnerIndex: winner === 'A' ? m.tournamentContext.teamAIndex : m.tournamentContext.teamBIndex,
        }
      : {}
    enqueue(
      m.id,
      {
        teamAName: m.teamAName,
        teamBName: m.teamBName,
        teamAPlayerIds: m.teamAPlayerIds,
        teamBPlayerIds: m.teamBPlayerIds,
        teamAPlayerNames: m.teamAPlayerNames,
        teamBPlayerNames: m.teamBPlayerNames,
        scoreA: m.scoreA,
        scoreB: m.scoreB,
        winner,
        picaPicaPlayed: m.picaPicaRounds > 0,
        picaPicaTotalA: m.picaPicaTotalA,
        picaPicaTotalB: m.picaPicaTotalB,
        picaPicaRounds: m.picaPicaRoundsHistory,
        durationSeconds,
        scoreEvents: m.scoreEvents,
        recordedByUserId: m.recordedByUserId,
        ...tournamentFields,
      },
      m.finishedAt,
    )
  }, [state.activeMatch, enqueue])

  useEffect(() => {
    setState((s) => {
      const m = s.activeMatch
      const saved = m ? savedByLocalId[m.id] : undefined
      return m && saved && !m.saved ? { ...s, activeMatch: { ...m, saved } } : s
    })
  }, [savedByLocalId])

  const isSyncPending = Boolean(
    state.activeMatch && state.activeMatch.status === 'finished' && pendingIds.includes(state.activeMatch.id),
  )

  const eloForActiveMatch = state.activeMatch?.saved?.elo ?? null

  const startMatch = useCallback(
    (setup: {
      teamAName: string
      teamBName: string
      teamAPlayerIds: string[]
      teamBPlayerIds: string[]
      teamAPlayerNames: string[]
      teamBPlayerNames: string[]
      pairings: Pairing[]
      tournamentContext?: TournamentContext
    }) => {
      setState((s) => ({
        ...s,
        activeMatch: buildFreshMatch({
          teamAName: setup.teamAName.trim() || 'Equipo A',
          teamBName: setup.teamBName.trim() || 'Equipo B',
          teamAPlayerIds: setup.teamAPlayerIds,
          teamBPlayerIds: setup.teamBPlayerIds,
          teamAPlayerNames: setup.teamAPlayerNames,
          teamBPlayerNames: setup.teamBPlayerNames,
          pairings: setup.pairings,
          manoTeam: 'A',
          tournamentContext: setup.tournamentContext,
          recordedByUserId: currentUserId,
        }),
      }))
    },
    [currentUserId],
  )

  const clearMatch = useCallback(() => {
    setState((s) => ({ ...s, activeMatch: null }))
  }, [])

  const rematch = useCallback(() => {
    setState((s) => {
      const prev = s.activeMatch
      if (!prev) return s
      return {
        ...s,
        activeMatch: buildFreshMatch({
          teamAName: prev.teamAName,
          teamBName: prev.teamBName,
          teamAPlayerIds: prev.teamAPlayerIds,
          teamBPlayerIds: prev.teamBPlayerIds,
          teamAPlayerNames: prev.teamAPlayerNames,
          teamBPlayerNames: prev.teamBPlayerNames,
          pairings: prev.pairings,
          manoTeam: prev.manoTeam === 'A' ? 'B' : 'A',
          recordedByUserId: currentUserId,
        }),
      }
    })
  }, [currentUserId])

  const addPoint = useCallback((team: 'A' | 'B') => {
    setState((s) => {
      if (!s.activeMatch || s.activeMatch.status !== 'playing') return s
      const m = s.activeMatch
      const updated: ActiveMatch = {
        ...m,
        scoreA: team === 'A' ? m.scoreA + 1 : m.scoreA,
        scoreB: team === 'B' ? m.scoreB + 1 : m.scoreB,
        scoreEvents: [...m.scoreEvents, { team, atSeconds: elapsedSeconds(m.startedAt), delta: 1 }],
      }
      return { ...s, activeMatch: confirmIfNeeded(updated) }
    })
  }, [])

  const subtractPoint = useCallback((team: 'A' | 'B') => {
    setState((s) => {
      if (!s.activeMatch || s.activeMatch.status !== 'playing') return s
      const m = s.activeMatch
      const current = team === 'A' ? m.scoreA : m.scoreB
      if (current <= 0) return s
      const updated: ActiveMatch = {
        ...m,
        scoreA: team === 'A' ? m.scoreA - 1 : m.scoreA,
        scoreB: team === 'B' ? m.scoreB - 1 : m.scoreB,
        scoreEvents: undoLastPointFor(m.scoreEvents, team),
      }
      return { ...s, activeMatch: updated }
    })
  }, [])

  const enterPicaPica = useCallback(() => {
    setState((s) => {
      if (!s.activeMatch || s.activeMatch.status !== 'playing') return s
      return {
        ...s,
        activeMatch: {
          ...s.activeMatch,
          inPicaPica: true,
          picaPicaDuels: s.activeMatch.pairings.map(() => ({ scoreA: 0, scoreB: 0 })),
        },
      }
    })
  }, [])

  const cancelPicaPica = useCallback(() => {
    setState((s) => {
      if (!s.activeMatch || !s.activeMatch.inPicaPica) return s
      return { ...s, activeMatch: { ...s.activeMatch, inPicaPica: false, picaPicaDuels: [] } }
    })
  }, [])

  const addPicaPicaPoint = useCallback((duelIndex: number, team: 'A' | 'B') => {
    setState((s) => {
      if (!s.activeMatch || !s.activeMatch.inPicaPica) return s
      const m = s.activeMatch
      const duels = m.picaPicaDuels.map((d, i) =>
        i === duelIndex
          ? { scoreA: team === 'A' ? d.scoreA + 1 : d.scoreA, scoreB: team === 'B' ? d.scoreB + 1 : d.scoreB }
          : d,
      )
      return { ...s, activeMatch: { ...m, picaPicaDuels: duels } }
    })
  }, [])

  const subtractPicaPicaPoint = useCallback((duelIndex: number, team: 'A' | 'B') => {
    setState((s) => {
      if (!s.activeMatch || !s.activeMatch.inPicaPica) return s
      const m = s.activeMatch
      const duel = m.picaPicaDuels[duelIndex]
      const current = team === 'A' ? duel.scoreA : duel.scoreB
      if (current <= 0) return s
      const duels = m.picaPicaDuels.map((d, i) =>
        i === duelIndex
          ? { scoreA: team === 'A' ? d.scoreA - 1 : d.scoreA, scoreB: team === 'B' ? d.scoreB - 1 : d.scoreB }
          : d,
      )
      return { ...s, activeMatch: { ...m, picaPicaDuels: duels } }
    })
  }, [])

  const closePicaPica = useCallback(() => {
    setState((s) => {
      if (!s.activeMatch || !s.activeMatch.inPicaPica) return s
      const m = s.activeMatch
      const sumA = m.picaPicaDuels.reduce((acc, d) => acc + d.scoreA, 0)
      const sumB = m.picaPicaDuels.reduce((acc, d) => acc + d.scoreB, 0)
      const diff = sumA - sumB
      const winnerTeam: 'A' | 'B' | null = diff > 0 ? 'A' : diff < 0 ? 'B' : null
      const scoreEvents = winnerTeam
        ? [
            ...m.scoreEvents,
            { team: winnerTeam, atSeconds: elapsedSeconds(m.startedAt), delta: Math.abs(diff), picaPica: true as const },
          ]
        : m.scoreEvents
      const updated: ActiveMatch = {
        ...m,
        scoreA: m.scoreA + (diff > 0 ? diff : 0),
        scoreB: m.scoreB + (diff < 0 ? -diff : 0),
        inPicaPica: false,
        picaPicaDuels: [],
        picaPicaTotalA: m.picaPicaTotalA + sumA,
        picaPicaTotalB: m.picaPicaTotalB + sumB,
        picaPicaRounds: m.picaPicaRounds + 1,
        picaPicaRoundsHistory: [...m.picaPicaRoundsHistory, currentPicaPicaRound(m)],
        scoreEvents,
      }
      return { ...s, activeMatch: confirmIfNeeded(updated) }
    })
  }, [])

  // El cartel de "¿partido terminado?" (MatchLive) llama a esto para cerrar
  // de verdad el partido, o a backToScoreboard para seguir jugando.
  const confirmFinish = useCallback(() => {
    setState((s) => {
      const m = s.activeMatch
      if (!m || m.status !== 'confirming') return s
      return { ...s, activeMatch: { ...m, status: 'finished', finishedAt: new Date().toISOString(), inPicaPica: false } }
    })
  }, [])

  const backToScoreboard = useCallback(() => {
    setState((s) => {
      const m = s.activeMatch
      if (!m || m.status !== 'confirming') return s
      return { ...s, activeMatch: { ...m, status: 'playing' } }
    })
  }, [])

  // Para corregir un error de carga recién cometido: deshace el último
  // pica-pica jugado (saca su efecto del marcador y de los totales) y lo
  // deja otra vez en edición, con los mismos puntos que tenía, para que se
  // puedan corregir y volver a cerrar con closePicaPica como si nada. No se
  // puede usar si esa ronda fue la que terminó el partido (ya se mandó a la
  // cola de sincronización, y reabrirlo no cancela ese envío).
  const editLastPicaPica = useCallback(() => {
    setState((s) => {
      const m = s.activeMatch
      if (!m || m.status !== 'playing' || m.inPicaPica || m.picaPicaRoundsHistory.length === 0) return s
      const lastRound = m.picaPicaRoundsHistory[m.picaPicaRoundsHistory.length - 1]
      const sumA = lastRound.duels.reduce((acc, d) => acc + d.scoreA, 0)
      const sumB = lastRound.duels.reduce((acc, d) => acc + d.scoreB, 0)
      const diff = sumA - sumB

      // Saca el evento que esa ronda había sumado (si tuvo ganador: un
      // empate no agrega ninguno), nunca un "+1" manual que por casualidad
      // tenga el mismo delta.
      const scoreEvents = [...m.scoreEvents]
      for (let i = scoreEvents.length - 1; i >= 0; i--) {
        if (scoreEvents[i].picaPica) {
          scoreEvents.splice(i, 1)
          break
        }
      }

      return {
        ...s,
        activeMatch: {
          ...m,
          scoreA: m.scoreA - (diff > 0 ? diff : 0),
          scoreB: m.scoreB - (diff < 0 ? -diff : 0),
          inPicaPica: true,
          picaPicaDuels: lastRound.duels.map((d) => ({ scoreA: d.scoreA, scoreB: d.scoreB })),
          picaPicaTotalA: m.picaPicaTotalA - sumA,
          picaPicaTotalB: m.picaPicaTotalB - sumB,
          picaPicaRounds: m.picaPicaRounds - 1,
          picaPicaRoundsHistory: m.picaPicaRoundsHistory.slice(0, -1),
          scoreEvents,
        },
      }
    })
  }, [])

  return {
    activeMatch: state.activeMatch,
    isSyncPending,
    eloForActiveMatch,
    startMatch,
    clearMatch,
    rematch,
    addPoint,
    subtractPoint,
    confirmFinish,
    backToScoreboard,
    enterPicaPica,
    cancelPicaPica,
    addPicaPicaPoint,
    subtractPicaPicaPoint,
    closePicaPica,
    editLastPicaPica,
  }
}
