// Cálculo puro (sin base de datos) del resumen de una temporada, a partir
// de los partidos y el historial de Elo de ese año ya traídos de la base.
// Separado de elo.ts porque esto no toca el cálculo de Elo en sí: solo
// agrega lo que ya quedó calculado y guardado por recomputeElo.

import { toArgentina } from './seasonYear.js'
import { MISSING_DURATION_SECONDS } from './matchDuration.js'
import { computeTiers, type Tier } from './tier.js'
import { aggregateMatchPicaPica, CALIBRATION_GAMES, roundElo, type EloRound } from './elo.js'
import { computeStreaks } from '../streaks.js'

export interface SeasonMatchRow {
  id: string
  teamAPlayerIds: string[]
  teamBPlayerIds: string[]
  teamAPlayerNames: string[]
  teamBPlayerNames: string[]
  winner: 'A' | 'B'
  scoreA: number
  scoreB: number
  picaPicaRounds: EloRound[]
  playedAt: string
  // Nulo en los partidos guardados antes de este campo (no hay forma de
  // reconstruirlo después del hecho) — "partido maratón" simplemente los
  // ignora, igual que myEvolution ignora partidos sin datos de Elo.
  durationSeconds: number | null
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
  // El mismo tier relativo que muestra el Ranking (ver api/_lib/tier.ts), con
  // los datos de esta temporada: null si todavía está calibrando.
  tier: Tier | null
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
  // El tier que tenía cada uno justo antes de ese partido, en el mismo orden
  // que los nombres: null si todavía estaba calibrando.
  winnerTiers: (Tier | null)[]
  loserNames: string[]
  loserTiers: (Tier | null)[]
  scoreWinner: number
  scoreLoser: number
  eloSwing: number
}

// El más activo: no mide qué tan bien le fue a alguien, solo que jugó más
// partidos que cualquier otro en la temporada.
export interface SeasonMostActive {
  userId: string
  name: string
  played: number
}

// El que más mejoró: distinto del pico de Elo (que puede ser de alguien que
// llegó arriba temprano y no volvió a jugar) — esto es el Elo con el que
// terminó la temporada menos el que tenía ANTES de su primer partido del
// año, para premiar progreso real a lo largo de la temporada.
export interface SeasonMostImproved {
  userId: string
  name: string
  eloGain: number
}

// Mejor equipo: el grupo EXACTO de compañeros (todo el equipo tal cual
// jugó, no cada par de 2 por separado — en un grupo que juega 3v3, contar
// pares mezclaría tríos que en los hechos nunca existieron) con mejor
// rendimiento jugando juntos durante la temporada. Con mínimo de partidos
// juntos para no premiar un 1-0 de pura suerte.
export interface SeasonBestTeam {
  playerIds: string[]
  playerNames: string[]
  played: number
  won: number
  winRate: number
}

// Mejor rendimiento: el % de victorias más alto de la temporada, con un
// mínimo de partidos jugados (mismo umbral que "calibrando" en standings)
// para no premiar un 2-0 de pura suerte.
export interface SeasonBestRecord {
  userId: string
  name: string
  played: number
  won: number
  winRate: number
}

// Más victorias: quién ganó más partidos en total (no quién jugó más —
// eso ya lo cubre mostActive).
export interface SeasonMostWins {
  userId: string
  name: string
  won: number
}

// Tu verdugo / tu víctima favorita: el rival con el que peor/mejor te fue
// esta temporada (solo para quien pide el resumen, no es un dato del
// grupo). Con mínimo de partidos enfrentados, mismo motivo que la dupla.
export interface SeasonRivalStat {
  rivalId: string
  rivalName: string
  played: number
  won: number
  lost: number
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
  mostActive: SeasonMostActive | null
  mostImproved: SeasonMostImproved | null
  bestWinRate: SeasonBestRecord | null
  mostWins: SeasonMostWins | null
  myEvolution: { playedAt: string; eloAfter: number }[]
  myStats: SeasonPersonalStats | null
  myNemesis: SeasonRivalStat | null
  myFavoriteVictim: SeasonRivalStat | null
}

// Mínimo de partidos juntos/enfrentados para que el equipo o el rival
// cuenten: sin esto, un 1-0 de pura casualidad podría ganarle a una
// racha de verdad con una sola muestra.
const MIN_TEAM_GAMES = 3
const MIN_RIVAL_GAMES = 2

// Cómo quedó parado cada uno después de esos partidos (en orden cronológico):
// su Elo, su pico y su tier relativo a los demás. Con todos los de la
// temporada da la tabla final; con los anteriores a un partido, el tier que
// tenía cada uno en ese momento.
function standingAfter(matches: SeasonMatchRow[], eloRowsByMatch: Map<string, SeasonEloRow[]>) {
  const eloByUser = new Map<string, number>()
  const peakByUser = new Map<string, number>()
  const reachedAtByUser = new Map<string, string>()
  const playedByUser = new Map<string, number>()
  const wonByUser = new Map<string, number>()
  const addOne = (counts: Map<string, number>, id: string) => counts.set(id, (counts.get(id) ?? 0) + 1)
  for (const m of matches) {
    for (const id of [...m.teamAPlayerIds, ...m.teamBPlayerIds]) addOne(playedByUser, id)
    for (const id of m.winner === 'A' ? m.teamAPlayerIds : m.teamBPlayerIds) addOne(wonByUser, id)
    for (const row of eloRowsByMatch.get(m.id) ?? []) {
      eloByUser.set(row.userId, row.eloAfter)
      reachedAtByUser.set(row.userId, m.playedAt)
      peakByUser.set(row.userId, Math.max(peakByUser.get(row.userId) ?? -Infinity, row.eloAfter))
    }
  }
  const tiers = computeTiers(
    [...eloByUser.entries()].map(([userId, elo]) => ({
      userId,
      elo,
      peakElo: peakByUser.get(userId) ?? elo,
      matchesWon: wonByUser.get(userId) ?? 0,
      matchesPlayed: playedByUser.get(userId) ?? 0,
      eloReachedAt: reachedAtByUser.get(userId) ?? '',
    })),
  )
  return { eloByUser, peakByUser, tierByUser: new Map(tiers.map((t) => [t.userId, t.tier])) }
}

// Los tres primeros y entre cuántos. Quien jugó menos de CALIBRATION_GAMES en
// el año no ocupa puesto ni cuenta.
export function computePodium(standings: SeasonStanding[]): { of: number; top: { userId: string; name: string; elo: number }[] } {
  const ranked = standings.filter((s) => !s.calibrating)
  return { of: ranked.length, top: ranked.slice(0, 3).map(({ userId, name, elo }) => ({ userId, name, elo })) }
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
  const { eloByUser: latestEloByUser, peakByUser, tierByUser } = standingAfter(matches, eloRowsByMatch)
  // El orden y el tier se deciden con el Elo preciso (sin redondear); el
  // campo "elo" que se devuelve ya sale redondeado, porque es lo único de
  // este objeto que se muestra tal cual (ver roundElo en api/_lib/elo.ts).
  const standings: SeasonStanding[] = [...latestEloByUser.entries()]
    .map(([userId, preciseElo]) => ({
      userId,
      name: nameOf.get(userId) ?? '???',
      elo: roundElo(preciseElo),
      tier: tierByUser.get(userId) ?? null,
      calibrating: (matchesByPlayer.get(userId)?.length ?? 0) < CALIBRATION_GAMES,
      preciseElo,
    }))
    // Con el mismo Elo va primero el de mejor tier, para que la lista no quede
    // con un Tier 1 abajo de un Tier 2.
    .sort((a, b) => b.preciseElo - a.preciseElo || (a.tier ?? 9) - (b.tier ?? 9) || a.name.localeCompare(b.name))
    .map(({ preciseElo: _preciseElo, ...s }) => s)
  const champion = standings[0] ?? null

  // --- Pico de Elo: el valor más alto que tocó cualquiera en algún momento
  // de la temporada (no necesariamente el final).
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

  // --- El más activo: quién jugó más partidos en la temporada, sin
  // importar el resultado.
  let mostActive: SeasonMostActive | null = null
  for (const [userId, rows] of matchesByPlayer) {
    if (!mostActive || rows.length > mostActive.played) {
      mostActive = { userId, name: nameOf.get(userId) ?? '???', played: rows.length }
    }
  }

  // --- El que más mejoró: Elo con el que terminó menos el que tenía ANTES
  // de su primer partido del año (no el pico, que puede ser de alguien que
  // llegó arriba temprano y no volvió a jugar).
  const firstEloBeforeByUser = new Map<string, number>()
  const lastEloAfterByUser = new Map<string, number>()
  for (const row of eloRows) {
    if (!firstEloBeforeByUser.has(row.userId)) firstEloBeforeByUser.set(row.userId, row.eloBefore)
    lastEloAfterByUser.set(row.userId, row.eloAfter)
  }
  let mostImproved: SeasonMostImproved | null = null
  for (const [userId, firstBefore] of firstEloBeforeByUser) {
    const lastAfter = lastEloAfterByUser.get(userId) ?? firstBefore
    const gain = roundElo(lastAfter - firstBefore)
    if (!mostImproved || gain > mostImproved.eloGain) {
      mostImproved = { userId, name: nameOf.get(userId) ?? '???', eloGain: gain }
    }
  }

  // --- Mejor rendimiento y más victorias: una sola pasada contando cuántos
  // ganó cada uno, de la que salen las dos tarjetas (una es tasa con
  // mínimo de muestra, la otra es un máximo liso y llano, no necesita
  // mínimo).
  const winsByPlayer = new Map<string, number>()
  for (const [userId, rows] of matchesByPlayer) {
    let won = 0
    for (const r of rows) {
      const onA = r.teamAPlayerIds.includes(userId)
      if ((onA && r.winner === 'A') || (!onA && r.winner === 'B')) won++
    }
    winsByPlayer.set(userId, won)
  }
  let bestWinRate: SeasonBestRecord | null = null
  let mostWins: SeasonMostWins | null = null
  for (const [userId, rows] of matchesByPlayer) {
    const won = winsByPlayer.get(userId) ?? 0
    if (!mostWins || won > mostWins.won) {
      mostWins = { userId, name: nameOf.get(userId) ?? '???', won }
    }
    if (rows.length < CALIBRATION_GAMES) continue
    const winRate = won / rows.length
    if (!bestWinRate || winRate > bestWinRate.winRate || (winRate === bestWinRate.winRate && rows.length > bestWinRate.played)) {
      bestWinRate = { userId, name: nameOf.get(userId) ?? '???', played: rows.length, won, winRate }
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
  let myNemesis: SeasonRivalStat | null = null
  let myFavoriteVictim: SeasonRivalStat | null = null
  if (requestingUserId) {
    const myMatches = matches.filter(
      (m) => m.teamAPlayerIds.includes(requestingUserId) || m.teamBPlayerIds.includes(requestingUserId),
    )
    if (myMatches.length > 0) {
      const teammateIds = new Set<string>()
      const rivalIds = new Set<string>()
      const rivalStats = new Map<string, { played: number; won: number }>()
      let won = 0
      for (const m of myMatches) {
        const onA = m.teamAPlayerIds.includes(requestingUserId)
        const myTeam = onA ? m.teamAPlayerIds : m.teamBPlayerIds
        const rivalTeam = onA ? m.teamBPlayerIds : m.teamAPlayerIds
        const iWon = (onA && m.winner === 'A') || (!onA && m.winner === 'B')
        for (const id of myTeam) if (id !== requestingUserId) teammateIds.add(id)
        for (const id of rivalTeam) {
          rivalIds.add(id)
          const entry = rivalStats.get(id) ?? { played: 0, won: 0 }
          entry.played += 1
          if (iWon) entry.won += 1
          rivalStats.set(id, entry)
        }
        if (iWon) won++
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

      // --- Tu verdugo (peor record tuyo) y tu víctima favorita (mejor
      // record tuyo), entre los rivales que enfrentaste suficientes veces
      // esta temporada como para que no sea solo un partido suelto.
      for (const [rivalId, s] of rivalStats) {
        if (s.played < MIN_RIVAL_GAMES) continue
        const lost = s.played - s.won
        const stat: SeasonRivalStat = { rivalId, rivalName: nameOf.get(rivalId) ?? '???', played: s.played, won: s.won, lost }
        const winRate = s.won / s.played
        if (!myNemesis || winRate < myNemesis.won / myNemesis.played || (winRate === myNemesis.won / myNemesis.played && s.played > myNemesis.played)) {
          myNemesis = stat
        }
        if (
          !myFavoriteVictim ||
          winRate > myFavoriteVictim.won / myFavoriteVictim.played ||
          (winRate === myFavoriteVictim.won / myFavoriteVictim.played && s.played > myFavoriteVictim.played)
        ) {
          myFavoriteVictim = stat
        }
      }
    }
  }

  return {
    standings,
    champion,
    peakElo,
    bestStreak,
    mostActive,
    mostImproved,
    bestWinRate,
    mostWins,
    myEvolution,
    myStats,
    myNemesis,
    myFavoriteVictim,
  }
}

// ===== Datos curiosos (pantalla aparte, no el resumen "serio" de arriba) =====
//
// Todo lo de acá representa al GRUPO entero, nunca a una persona puntual
// (a diferencia de myStats/myNemesis/myFavoriteVictim de arriba): son
// datos para pasar el rato, tipo "resumen del año" de una app de música,
// no para juzgar el desempeño de nadie. Por eso tampoco llevan un mínimo
// de muestra como bestTeam/myNemesis — acá "el más X" es siempre un
// máximo o mínimo liso y llano, no una tasa que un solo partido pueda
// falsear.

// El cruce más repetido entre dos personas puntuales de lados opuestos.
// En 3v3 un mismo partido aporta a varios cruces (uno por cada par de
// rivales de lados distintos), igual que "rivalsCount" en myStats.
export interface SeasonClasico {
  playerAId: string
  playerAName: string
  playerBId: string
  playerBName: string
  timesFaced: number
}

// El equipo que más veces jugó junto, sea cual sea su récord — a
// diferencia de "mejor equipo" (bestTeam, acá abajo), que mide
// victorias, no frecuencia.
export interface SeasonMostPlayedTeam {
  playerIds: string[]
  playerNames: string[]
  played: number
}

// El más social: quién enfrentó a más rivales DISTINTOS (no el que más
// jugó, sino el que jugó contra más gente distinta).
export interface SeasonMostSocial {
  userId: string
  name: string
  rivalsCount: number
}

// Partido más largo / más corto: duration_seconds es nulo en partidos de
// antes de que se empezara a guardar, así que puede no haber ninguno que
// califique para cualquiera de los dos.
export interface SeasonMatchDuration {
  matchId: string
  playedAt: string
  teamANames: string[]
  teamBNames: string[]
  durationSeconds: number
}

// El pica-pica con mayor/menor diferencia de puntos de toda la
// temporada (antes vivía en el resumen de temporada como "la paliza del
// año"; se mudó acá por ser un dato curioso, no uno importante).
export interface SeasonPicaPicaMargin {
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

export interface SeasonFunFacts {
  totalMatches: number
  totalPoints: number
  totalDurationSeconds: number
  // Hay partidos sin duración: el total es aproximado.
  totalDurationEstimated: boolean
  busiestMonth: { month: number; count: number } | null
  busiestDay: { date: string; count: number } | null
  clasico: SeasonClasico | null
  mostPlayedTeam: SeasonMostPlayedTeam | null
  mostSocial: SeasonMostSocial | null
  bestTeam: SeasonBestTeam | null
  longestMatch: SeasonMatchDuration | null
  shortestMatch: SeasonMatchDuration | null
  biggestUpset: SeasonUpset | null
  // Aproximado a propósito (ver el comentario de aggregateMatchPicaPica
  // más abajo): cuenta cualquier duelo que no haya quedado en 0-0, aunque
  // le falten los ids para poder decir de quién fue cada margen.
  totalPicaPicaDuels: number
  biggestPicaPicaMargin: SeasonPicaPicaMargin | null
}

export function computeFunFacts(
  matches: SeasonMatchRow[],
  eloRows: SeasonEloRow[],
  users: { id: string; name: string }[],
): SeasonFunFacts {
  const nameOf = new Map(users.map((u) => [u.id, u.name]))
  const matchById = new Map(matches.map((m) => [m.id, m]))
  const eloRowsByMatch = new Map<string, SeasonEloRow[]>()
  for (const row of eloRows) {
    const list = eloRowsByMatch.get(row.matchId)
    if (list) list.push(row)
    else eloRowsByMatch.set(row.matchId, [row])
  }

  const totalMatches = matches.length
  const totalPoints = matches.reduce((sum, m) => sum + m.scoreA + m.scoreB, 0)
  const totalDurationSeconds = matches.reduce((sum, m) => sum + (m.durationSeconds || MISSING_DURATION_SECONDS), 0)
  const totalDurationEstimated = matches.some((m) => !m.durationSeconds)

  // --- El mes con más partidos y la noche (fecha puntual) con más
  // partidos jugados de una sola tanda.
  const byMonth = new Map<number, number>()
  const byDay = new Map<string, number>()
  for (const m of matches) {
    const playedLocal = toArgentina(m.playedAt)
    const month = playedLocal.getUTCMonth()
    byMonth.set(month, (byMonth.get(month) ?? 0) + 1)
    const day = playedLocal.toISOString().slice(0, 10)
    byDay.set(day, (byDay.get(day) ?? 0) + 1)
  }
  let busiestMonth: { month: number; count: number } | null = null
  for (const [month, count] of byMonth) {
    if (!busiestMonth || count > busiestMonth.count) busiestMonth = { month, count }
  }
  let busiestDay: { date: string; count: number } | null = null
  for (const [date, count] of byDay) {
    if (!busiestDay || count > busiestDay.count) busiestDay = { date, count }
  }

  // --- El clásico del año.
  const clasicoKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const clasicoStats = new Map<string, { aId: string; bId: string; timesFaced: number }>()
  for (const m of matches) {
    for (const a of m.teamAPlayerIds) {
      for (const b of m.teamBPlayerIds) {
        const key = clasicoKey(a, b)
        const entry = clasicoStats.get(key) ?? { aId: a, bId: b, timesFaced: 0 }
        entry.timesFaced += 1
        clasicoStats.set(key, entry)
      }
    }
  }
  let clasico: SeasonClasico | null = null
  for (const c of clasicoStats.values()) {
    if (!clasico || c.timesFaced > clasico.timesFaced) {
      clasico = {
        playerAId: c.aId,
        playerAName: nameOf.get(c.aId) ?? '???',
        playerBId: c.bId,
        playerBName: nameOf.get(c.bId) ?? '???',
        timesFaced: c.timesFaced,
      }
    }
  }

  // --- El equipo que más jugó junto (misma noción de "grupo exacto" que
  // bestTeam en computeSeasonSummary, pero ordenando por partidos jugados
  // en vez de por rendimiento).
  const teamFreq = new Map<string, { ids: string[]; played: number }>()
  for (const m of matches) {
    for (const ids of [m.teamAPlayerIds, m.teamBPlayerIds]) {
      if (ids.length < 2) continue
      const sortedIds = [...ids].sort()
      const key = sortedIds.join('|')
      const entry = teamFreq.get(key) ?? { ids: sortedIds, played: 0 }
      entry.played += 1
      teamFreq.set(key, entry)
    }
  }
  let mostPlayedTeam: SeasonMostPlayedTeam | null = null
  for (const t of teamFreq.values()) {
    if (!mostPlayedTeam || t.played > mostPlayedTeam.played) {
      mostPlayedTeam = { playerIds: t.ids, playerNames: t.ids.map((id) => nameOf.get(id) ?? '???'), played: t.played }
    }
  }

  // --- El más social.
  const rivalsByPlayer = new Map<string, Set<string>>()
  for (const m of matches) {
    for (const a of m.teamAPlayerIds) {
      const set = rivalsByPlayer.get(a) ?? new Set<string>()
      for (const b of m.teamBPlayerIds) set.add(b)
      rivalsByPlayer.set(a, set)
    }
    for (const b of m.teamBPlayerIds) {
      const set = rivalsByPlayer.get(b) ?? new Set<string>()
      for (const a of m.teamAPlayerIds) set.add(a)
      rivalsByPlayer.set(b, set)
    }
  }
  let mostSocial: SeasonMostSocial | null = null
  for (const [userId, rivals] of rivalsByPlayer) {
    if (!mostSocial || rivals.size > mostSocial.rivalsCount) {
      mostSocial = { userId, name: nameOf.get(userId) ?? '???', rivalsCount: rivals.size }
    }
  }

  // --- Mejor equipo: el grupo EXACTO que compartió lado (todo el equipo,
  // no cada par de 2 por separado — en un grupo que juega 3v3 eso
  // mezclaría tríos que en los hechos nunca jugaron juntos como tales). Se
  // identifica por el conjunto de ids sin importar el orden, así un mismo
  // trío cuenta junto aunque haya quedado guardado como team_a una vez y
  // team_b otra. Con mínimo de partidos juntos para no premiar un 1-0 de
  // pura suerte (a diferencia de mostPlayedTeam, que es frecuencia pura).
  const teamStats = new Map<string, { ids: string[]; played: number; won: number }>()
  for (const m of matches) {
    const sides: { ids: string[]; won: boolean }[] = [
      { ids: m.teamAPlayerIds, won: m.winner === 'A' },
      { ids: m.teamBPlayerIds, won: m.winner === 'B' },
    ]
    for (const side of sides) {
      if (side.ids.length < 2) continue
      const sortedIds = [...side.ids].sort()
      const key = sortedIds.join('|')
      const entry = teamStats.get(key) ?? { ids: sortedIds, played: 0, won: 0 }
      entry.played += 1
      if (side.won) entry.won += 1
      teamStats.set(key, entry)
    }
  }
  let bestTeam: SeasonBestTeam | null = null
  for (const t of teamStats.values()) {
    if (t.played < MIN_TEAM_GAMES) continue
    const winRate = t.won / t.played
    if (!bestTeam || winRate > bestTeam.winRate || (winRate === bestTeam.winRate && t.played > bestTeam.played)) {
      bestTeam = {
        playerIds: t.ids,
        playerNames: t.ids.map((id) => nameOf.get(id) ?? '???'),
        played: t.played,
        won: t.won,
        winRate,
      }
    }
  }

  // --- Partido más largo / más corto.
  let longestMatch: SeasonMatchDuration | null = null
  let shortestMatch: SeasonMatchDuration | null = null
  for (const m of matches) {
    if (!m.durationSeconds || m.durationSeconds <= 0) continue
    const entry: SeasonMatchDuration = {
      matchId: m.id,
      playedAt: m.playedAt,
      teamANames: m.teamAPlayerNames,
      teamBNames: m.teamBPlayerNames,
      durationSeconds: m.durationSeconds,
    }
    if (!longestMatch || m.durationSeconds > longestMatch.durationSeconds) longestMatch = entry
    if (!shortestMatch || m.durationSeconds < shortestMatch.durationSeconds) shortestMatch = entry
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
    const { tierByUser } = standingAfter(matches.slice(0, matches.indexOf(match)), eloRowsByMatch)
    const tiersOf = (ids: string[]) => ids.map((id) => tierByUser.get(id) ?? null)
    biggestUpset = {
      matchId: match.id,
      playedAt: match.playedAt,
      winnerNames: winnerIds.map((id) => nameOf.get(id) ?? '???'),
      winnerTiers: tiersOf(winnerIds),
      loserNames: loserIds.map((id) => nameOf.get(id) ?? '???'),
      loserTiers: tiersOf(loserIds),
      scoreWinner: match.winner === 'A' ? match.scoreA : match.scoreB,
      scoreLoser: match.winner === 'A' ? match.scoreB : match.scoreA,
      eloSwing: roundElo(row.eloTeamDelta),
    }
  }

  // --- Pica-pica: total jugado y la paliza del año (mayor diferencia). Se
  // descartó el espejo ("el más peleado", menor diferencia): con empates
  // frecuentes en el pica-pica, esa tarjeta terminaba cayendo en margen 0
  // demasiado seguido como para decir nada interesante.
  let totalPicaPicaDuels = 0
  let biggestPicaPicaMargin: SeasonPicaPicaMargin | null = null
  for (const m of matches) {
    if (m.picaPicaRounds.length === 0) continue
    for (const d of aggregateMatchPicaPica(m.picaPicaRounds)) {
      if (d.scoreA === 0 && d.scoreB === 0) continue
      totalPicaPicaDuels += 1
      if (!d.aId || !d.bId) continue
      const margin = Math.abs(d.scoreA - d.scoreB)
      const aWon = d.scoreA >= d.scoreB
      const entry: SeasonPicaPicaMargin = {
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
      if (!biggestPicaPicaMargin || margin > biggestPicaPicaMargin.margin) biggestPicaPicaMargin = entry
    }
  }

  return {
    totalMatches,
    totalPoints,
    totalDurationSeconds,
    totalDurationEstimated,
    busiestMonth,
    busiestDay,
    clasico,
    mostPlayedTeam,
    mostSocial,
    bestTeam,
    longestMatch,
    shortestMatch,
    biggestUpset,
    totalPicaPicaDuels,
    biggestPicaPicaMargin,
  }
}
