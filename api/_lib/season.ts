// Cálculo puro (sin base de datos) del resumen de una temporada, a partir
// de los partidos y el historial de Elo de ese año ya traídos de la base.
// Separado de elo.ts porque esto no toca el cálculo de Elo en sí: solo
// agrega lo que ya quedó calculado y guardado por recomputeElo.

import { aggregateMatchPicaPica, CALIBRATION_GAMES, eloTierFromRating, roundElo, type EloRound, type EloTier } from './elo.js'
import { computeStreaks } from '../streaks.js'

export interface SeasonMatchRow {
  id: string
  teamAPlayerIds: string[]
  teamBPlayerIds: string[]
  winner: 'A' | 'B'
  scoreA: number
  scoreB: number
  picaPicaRounds: EloRound[]
  playedAt: string
}

export interface SeasonEloRow {
  matchId: string
  userId: string
  eloBefore: number
  eloTeamDelta: number
  eloPicaDelta: number
  eloAfter: number
}

export interface SeasonStanding {
  userId: string
  name: string
  elo: number
  tier: EloTier
  // Mismo criterio que en Ranking/Jugadores/Perfil (CALIBRATION_GAMES en
  // api/_lib/elo.ts), pero contando solo los partidos DE ESTA temporada:
  // es ese conteo el que de verdad usó el motor para elegir el K-factor al
  // recalcular este año (arranca de cero cada 1° de enero), así que el
  // "confiable o no" tiene que medirse con la misma vara.
  calibrating: boolean
}

export interface SeasonPeak {
  userId: string
  name: string
  value: number
}

export interface SeasonUpset {
  matchId: string
  playedAt: string
  winnerNames: string[]
  winnerTier: EloTier
  loserNames: string[]
  loserTier: EloTier
  scoreWinner: number
  scoreLoser: number
  eloSwing: number
}

// "La paliza del año" del pica-pica: a diferencia del batacazo (que mide
// sorpresa — un desfavorecido que ganó), esto mide paliza — la mayor
// diferencia de puntos en un solo duelo, sin importar quién era favorito.
// Son dos cosas distintas a propósito, no una duplicada de la otra.
export interface SeasonPicaPicaBlowout {
  matchId: string
  playedAt: string
  winnerId: string
  winnerName: string
  loserId: string
  loserName: string
  scoreWinner: number
  scoreLoser: number
  margin: number
}

// Los números personales de quien pide el resumen (no de todo el grupo):
// partidos jugados/ganados/perdidos, efectividad, y con cuántos compañeros
// y rivales distintos jugó en la temporada.
export interface SeasonPersonalStats {
  played: number
  won: number
  lost: number
  winRate: number
  teammatesCount: number
  rivalsCount: number
}

export interface SeasonSummary {
  standings: SeasonStanding[]
  champion: SeasonStanding | null
  peakElo: SeasonPeak | null
  bestStreak: SeasonPeak | null
  biggestUpset: SeasonUpset | null
  biggestPicaPicaBlowout: SeasonPicaPicaBlowout | null
  myEvolution: { playedAt: string; eloAfter: number }[]
  myStats: SeasonPersonalStats | null
}

// El llamador garantiza que matches venga ordenado cronológicamente
// ascendente (mismo contrato que recomputeEloHistory): varios cálculos de
// acá (standings, evolución) dependen de ese orden.
export function computeSeasonSummary(
  matches: SeasonMatchRow[],
  eloRows: SeasonEloRow[],
  users: { id: string; name: string }[],
  requestingUserId?: string,
): SeasonSummary {
  const nameOf = new Map(users.map((u) => [u.id, u.name]))
  const matchById = new Map(matches.map((m) => [m.id, m]))

  const eloRowsByMatch = new Map<string, SeasonEloRow[]>()
  for (const row of eloRows) {
    const list = eloRowsByMatch.get(row.matchId)
    if (list) list.push(row)
    else eloRowsByMatch.set(row.matchId, [row])
  }

  // Partidos de cada jugador dentro de la temporada: hace falta tanto para
  // la mejor racha como para saber si todavía está calibrando (ver
  // SeasonStanding.calibrating más abajo).
  const matchesByPlayer = new Map<string, SeasonMatchRow[]>()
  for (const m of matches) {
    for (const pid of [...m.teamAPlayerIds, ...m.teamBPlayerIds]) {
      const list = matchesByPlayer.get(pid)
      if (list) list.push(m)
      else matchesByPlayer.set(pid, [m])
    }
  }

  // --- Standings: el Elo de cada uno después de su último partido de la
  // temporada (recorriendo los partidos en orden, "lo último que se vio" va
  // quedando pisado por lo más reciente).
  const latestEloByUser = new Map<string, number>()
  for (const m of matches) {
    for (const row of eloRowsByMatch.get(m.id) ?? []) {
      latestEloByUser.set(row.userId, row.eloAfter)
    }
  }
  // El orden y el tier se deciden con el Elo preciso (sin redondear); el
  // campo "elo" que se devuelve ya sale redondeado, porque es lo único de
  // este objeto que se muestra tal cual (ver roundElo en api/_lib/elo.ts).
  const standings: SeasonStanding[] = [...latestEloByUser.entries()]
    .map(([userId, preciseElo]) => ({
      userId,
      name: nameOf.get(userId) ?? '???',
      elo: roundElo(preciseElo),
      tier: eloTierFromRating(preciseElo),
      calibrating: (matchesByPlayer.get(userId)?.length ?? 0) < CALIBRATION_GAMES,
      preciseElo,
    }))
    .sort((a, b) => b.preciseElo - a.preciseElo || a.name.localeCompare(b.name))
    .map(({ preciseElo: _preciseElo, ...s }) => s)
  const champion = standings[0] ?? null

  // --- Pico de Elo: el valor más alto que tocó cualquiera en algún momento
  // de la temporada (no necesariamente el final).
  const peakByUser = new Map<string, number>()
  for (const row of eloRows) {
    const current = peakByUser.get(row.userId) ?? -Infinity
    if (row.eloAfter > current) peakByUser.set(row.userId, row.eloAfter)
  }
  let peakElo: SeasonPeak | null = null
  let peakPreciseValue = -Infinity
  for (const [userId, value] of peakByUser) {
    if (value > peakPreciseValue) {
      peakPreciseValue = value
      peakElo = { userId, name: nameOf.get(userId) ?? '???', value: roundElo(value) }
    }
  }

  // --- Mejor racha: la racha ganadora más larga de cada uno dentro de la
  // temporada (misma lógica que ya usa el ranking general, pero acotada a
  // los partidos de este año).
  let bestStreak: SeasonPeak | null = null
  for (const [userId, rows] of matchesByPlayer) {
    const { best } = computeStreaks(
      rows.map((r) => ({ winner: r.winner, team_a_player_ids: r.teamAPlayerIds })),
      userId,
    )
    if (!bestStreak || best > bestStreak.value) bestStreak = { userId, name: nameOf.get(userId) ?? '???', value: best }
  }

  // --- Batacazo del año: el mayor salto de Elo que le tocó a alguien en un
  // solo partido ganado (ver api/_lib/elo.ts: solo el bando que ganó puede
  // tener delta positivo, así que el máximo ya identifica al "sorprendido
  // para bien" sin hacer falta reconstruir el expected score).
  let biggestUpset: SeasonUpset | null = null
  let biggestDelta = 0
  for (const row of eloRows) {
    if (row.eloTeamDelta <= biggestDelta) continue
    const match = matchById.get(row.matchId)
    if (!match) continue
    biggestDelta = row.eloTeamDelta
    const winnerIds = match.winner === 'A' ? match.teamAPlayerIds : match.teamBPlayerIds
    const loserIds = match.winner === 'A' ? match.teamBPlayerIds : match.teamAPlayerIds
    const eloBeforeOf = new Map((eloRowsByMatch.get(match.id) ?? []).map((r) => [r.userId, r.eloBefore]))
    const avg = (ids: string[]) => ids.reduce((sum, id) => sum + (eloBeforeOf.get(id) ?? 1000), 0) / ids.length
    biggestUpset = {
      matchId: match.id,
      playedAt: match.playedAt,
      winnerNames: winnerIds.map((id) => nameOf.get(id) ?? '???'),
      winnerTier: eloTierFromRating(avg(winnerIds)),
      loserNames: loserIds.map((id) => nameOf.get(id) ?? '???'),
      loserTier: eloTierFromRating(avg(loserIds)),
      scoreWinner: match.winner === 'A' ? match.scoreA : match.scoreB,
      scoreLoser: match.winner === 'A' ? match.scoreB : match.scoreA,
      eloSwing: roundElo(row.eloTeamDelta),
    }
  }

  // --- La paliza del año (pica-pica): el duelo con la mayor diferencia de
  // puntos de toda la temporada. Un empate exacto (que no sea 0-0, un
  // duelo que ni se llegó a jugar) nunca puede ganar esta comparación —
  // tiene margen 0 — así que no hace falta desempatarlo con cuidado.
  let biggestPicaPicaBlowout: SeasonPicaPicaBlowout | null = null
  for (const m of matches) {
    if (m.picaPicaRounds.length === 0) continue
    for (const d of aggregateMatchPicaPica(m.picaPicaRounds)) {
      if (!d.aId || !d.bId) continue
      if (d.scoreA === 0 && d.scoreB === 0) continue
      const margin = Math.abs(d.scoreA - d.scoreB)
      if (biggestPicaPicaBlowout && margin <= biggestPicaPicaBlowout.margin) continue
      const aWon = d.scoreA >= d.scoreB
      biggestPicaPicaBlowout = {
        matchId: m.id,
        playedAt: m.playedAt,
        winnerId: aWon ? d.aId : d.bId,
        winnerName: nameOf.get(aWon ? d.aId : d.bId) ?? '???',
        loserId: aWon ? d.bId : d.aId,
        loserName: nameOf.get(aWon ? d.bId : d.aId) ?? '???',
        scoreWinner: aWon ? d.scoreA : d.scoreB,
        scoreLoser: aWon ? d.scoreB : d.scoreA,
        margin,
      }
    }
  }

  // --- Mi evolución: el Elo de quien pide el resumen después de cada uno
  // de sus partidos de la temporada, en orden (para el gráfico).
  const myEvolution = requestingUserId
    ? eloRows
        .filter((r) => r.userId === requestingUserId)
        .map((r) => ({ playedAt: matchById.get(r.matchId)?.playedAt ?? '', eloAfter: roundElo(r.eloAfter) }))
        .sort((a, b) => a.playedAt.localeCompare(b.playedAt))
    : []

  // --- Tus números de la temporada: null si no jugó ningún partido (en vez
  // de mostrar un 0% de efectividad que no significaría nada).
  let myStats: SeasonPersonalStats | null = null
  if (requestingUserId) {
    const myMatches = matches.filter(
      (m) => m.teamAPlayerIds.includes(requestingUserId) || m.teamBPlayerIds.includes(requestingUserId),
    )
    if (myMatches.length > 0) {
      const teammateIds = new Set<string>()
      const rivalIds = new Set<string>()
      let won = 0
      for (const m of myMatches) {
        const onA = m.teamAPlayerIds.includes(requestingUserId)
        const myTeam = onA ? m.teamAPlayerIds : m.teamBPlayerIds
        const rivalTeam = onA ? m.teamBPlayerIds : m.teamAPlayerIds
        for (const id of myTeam) if (id !== requestingUserId) teammateIds.add(id)
        for (const id of rivalTeam) rivalIds.add(id)
        if ((onA && m.winner === 'A') || (!onA && m.winner === 'B')) won++
      }
      const played = myMatches.length
      myStats = {
        played,
        won,
        lost: played - won,
        winRate: won / played,
        teammatesCount: teammateIds.size,
        rivalsCount: rivalIds.size,
      }
    }
  }

  return { standings, champion, peakElo, bestStreak, biggestUpset, biggestPicaPicaBlowout, myEvolution, myStats }
}
