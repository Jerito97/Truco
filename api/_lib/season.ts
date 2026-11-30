// Cálculo puro (sin base de datos) del resumen de una temporada, a partir
// de los partidos y el historial de Elo de ese año ya traídos de la base.
// Separado de elo.ts porque esto no toca el cálculo de Elo en sí: solo
// agrega lo que ya quedó calculado y guardado por recomputeElo.

import { aggregateMatchPicaPica, CALIBRATION_GAMES, eloTierFromRating, type EloRound, type EloTier } from './elo.js'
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

export interface SeasonPicaPicaLeader {
  userId: string
  name: string
  duels: number
  won: number
  netElo: number
}

export interface SeasonSummary {
  standings: SeasonStanding[]
  champion: SeasonStanding | null
  peakElo: SeasonPeak | null
  bestStreak: SeasonPeak | null
  biggestUpset: SeasonUpset | null
  bestPicaPica: SeasonPicaPicaLeader | null
  myEvolution: { playedAt: string; eloAfter: number }[]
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
  const standings: SeasonStanding[] = [...latestEloByUser.entries()]
    .map(([userId, elo]) => ({
      userId,
      name: nameOf.get(userId) ?? '???',
      elo,
      tier: eloTierFromRating(elo),
      calibrating: (matchesByPlayer.get(userId)?.length ?? 0) < CALIBRATION_GAMES,
    }))
    .sort((a, b) => b.elo - a.elo || a.name.localeCompare(b.name))
  const champion = standings[0] ?? null

  // --- Pico de Elo: el valor más alto que tocó cualquiera en algún momento
  // de la temporada (no necesariamente el final).
  const peakByUser = new Map<string, number>()
  for (const row of eloRows) {
    const current = peakByUser.get(row.userId) ?? -Infinity
    if (row.eloAfter > current) peakByUser.set(row.userId, row.eloAfter)
  }
  let peakElo: SeasonPeak | null = null
  for (const [userId, value] of peakByUser) {
    if (!peakElo || value > peakElo.value) peakElo = { userId, name: nameOf.get(userId) ?? '???', value }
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
      eloSwing: row.eloTeamDelta,
    }
  }

  // --- Mejor pica-pica: quien más Elo neto sumó en duelos de pica-pica
  // durante la temporada.
  const picaEloByMatchAndUser = new Map<string, number>()
  for (const row of eloRows) {
    picaEloByMatchAndUser.set(`${row.matchId}|${row.userId}`, row.eloPicaDelta)
  }
  const picaStats = new Map<string, { duels: number; won: number; netElo: number }>()
  const bumpPica = (userId: string, won: boolean, netElo: number) => {
    const current = picaStats.get(userId) ?? { duels: 0, won: 0, netElo: 0 }
    current.duels += 1
    if (won) current.won += 1
    current.netElo += netElo
    picaStats.set(userId, current)
  }
  for (const m of matches) {
    if (m.picaPicaRounds.length === 0) continue
    for (const d of aggregateMatchPicaPica(m.picaPicaRounds)) {
      if (!d.aId || !d.bId) continue
      if (d.scoreA === 0 && d.scoreB === 0) continue
      bumpPica(d.aId, d.scoreA > d.scoreB, picaEloByMatchAndUser.get(`${m.id}|${d.aId}`) ?? 0)
      bumpPica(d.bId, d.scoreB > d.scoreA, picaEloByMatchAndUser.get(`${m.id}|${d.bId}`) ?? 0)
    }
  }
  let bestPicaPica: SeasonPicaPicaLeader | null = null
  for (const [userId, stats] of picaStats) {
    if (!bestPicaPica || stats.netElo > bestPicaPica.netElo) {
      bestPicaPica = { userId, name: nameOf.get(userId) ?? '???', duels: stats.duels, won: stats.won, netElo: stats.netElo }
    }
  }

  // --- Mi evolución: el Elo de quien pide el resumen después de cada uno
  // de sus partidos de la temporada, en orden (para el gráfico).
  const myEvolution = requestingUserId
    ? eloRows
        .filter((r) => r.userId === requestingUserId)
        .map((r) => ({ playedAt: matchById.get(r.matchId)?.playedAt ?? '', eloAfter: r.eloAfter }))
        .sort((a, b) => a.playedAt.localeCompare(b.playedAt))
    : []

  return { standings, champion, peakElo, bestStreak, biggestUpset, bestPicaPica, myEvolution }
}
