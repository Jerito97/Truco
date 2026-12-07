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

// Partido maratón: el más largo de la temporada (duration_seconds es nulo
// en partidos de antes de que se empezara a guardar, así que puede no
// haber ninguno que calificar).
export interface SeasonMarathon {
  matchId: string
  playedAt: string
  teamANames: string[]
  teamBNames: string[]
  durationSeconds: number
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
  bestTeam: SeasonBestTeam | null
  biggestUpset: SeasonUpset | null
  biggestPicaPicaBlowout: SeasonPicaPicaBlowout | null
  marathon: SeasonMarathon | null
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

  // --- Mejor equipo: el grupo EXACTO que compartió lado (todo el equipo,
  // no cada par de 2 por separado — en un grupo que juega 3v3 eso
  // mezclaría tríos que en los hechos nunca jugaron juntos como tales). Se
  // identifica por el conjunto de ids sin importar el orden, así un mismo
  // trío cuenta junto aunque haya quedado guardado como team_a una vez y
  // team_b otra.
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

  // --- Partido maratón: el más largo de la temporada (ver
  // SeasonMarathon más arriba sobre por qué puede no haber ninguno).
  let marathon: SeasonMarathon | null = null
  for (const m of matches) {
    if (!m.durationSeconds || m.durationSeconds <= 0) continue
    if (!marathon || m.durationSeconds > marathon.durationSeconds) {
      marathon = {
        matchId: m.id,
        playedAt: m.playedAt,
        teamANames: m.teamAPlayerNames,
        teamBNames: m.teamBPlayerNames,
        durationSeconds: m.durationSeconds,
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
    bestTeam,
    biggestUpset,
    biggestPicaPicaBlowout,
    marathon,
    myEvolution,
    myStats,
    myNemesis,
    myFavoriteVictim,
  }
}
