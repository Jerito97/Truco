import { describe, expect, it } from 'vitest'
import { computeFunFacts, computePodium, computeSeasonSummary, type SeasonEloRow, type SeasonMatchRow } from '../../api/_lib/season.js'

const USERS = [
  { id: 'a', name: 'Ana' },
  { id: 'b', name: 'Beto' },
  { id: 'c', name: 'Cata' },
  { id: 'd', name: 'Dani' },
]

function match(partial: Partial<SeasonMatchRow> & { id: string; playedAt: string }): SeasonMatchRow {
  return {
    teamAPlayerIds: ['a'],
    teamBPlayerIds: ['b'],
    teamAPlayerNames: ['Ana'],
    teamBPlayerNames: ['Beto'],
    winner: 'A',
    scoreA: 15,
    scoreB: 5,
    picaPicaRounds: [],
    durationSeconds: null,
    ...partial,
  }
}

describe('computeSeasonSummary', () => {
  it('arma standings por el último Elo visto de cada uno, ordenado desc', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01' }),
      match({ id: 'm2', playedAt: '2026-02-01', teamAPlayerIds: ['c'], teamBPlayerIds: ['d'] }),
    ]
    const eloRows: SeasonEloRow[] = [
      { matchId: 'm1', userId: 'a', eloBefore: 1000, eloTeamDelta: 20, eloPicaDelta: 0, eloAfter: 1020 },
      { matchId: 'm1', userId: 'b', eloBefore: 1000, eloTeamDelta: -20, eloPicaDelta: 0, eloAfter: 980 },
      { matchId: 'm2', userId: 'c', eloBefore: 1000, eloTeamDelta: 50, eloPicaDelta: 0, eloAfter: 1050 },
      { matchId: 'm2', userId: 'd', eloBefore: 1000, eloTeamDelta: -50, eloPicaDelta: 0, eloAfter: 950 },
    ]
    const summary = computeSeasonSummary(matches, eloRows, USERS)
    expect(summary.standings.map((s) => s.userId)).toEqual(['c', 'a', 'b', 'd'])
    expect(summary.champion?.userId).toBe('c')
  })

  it('el tier sale de comparar al grupo entre sí (como el Ranking), no de bandas fijas de Elo', () => {
    // Cinco jugadores ya calibrados: uno por tier, aunque estén casi empatados.
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5']
    const elos = [1095, 1094, 1093, 1092, 1091]
    const matches = [1, 2, 3, 4, 5].map((n) =>
      match({ id: `m${n}`, playedAt: `2026-01-0${n}`, teamAPlayerIds: ids.slice(0, 2), teamBPlayerIds: ids.slice(2) }),
    )
    matches.push(match({ id: 'm6', playedAt: '2026-01-06', teamAPlayerIds: ['nuevo'], teamBPlayerIds: ['p5'] }))
    const eloRows: SeasonEloRow[] = matches.slice(0, 5).flatMap((m) =>
      ids.map((userId, i) => ({ matchId: m.id, userId, eloBefore: 1000, eloTeamDelta: 0, eloPicaDelta: 0, eloAfter: elos[i] })),
    )
    eloRows.push({ matchId: 'm6', userId: 'nuevo', eloBefore: 1000, eloTeamDelta: 200, eloPicaDelta: 0, eloAfter: 1200 })
    const { standings } = computeSeasonSummary(matches, eloRows, USERS)
    expect(standings.map((s) => [s.userId, s.tier])).toEqual([
      ['nuevo', null],
      ['p1', 1],
      ['p2', 2],
      ['p3', 3],
      ['p4', 4],
      ['p5', 5],
    ])
  })

  it('con el mismo Elo, el de mejor tier va primero', () => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5']
    const users = ids.map((id, i) => ({ id, name: ['Zoe', 'Ana', 'Beto', 'Cata', 'Dani'][i] }))
    const matches = [1, 2, 3, 4, 5].map((n) =>
      match({ id: `m${n}`, playedAt: `2026-01-0${n}`, teamAPlayerIds: ids.slice(0, 2), teamBPlayerIds: ids.slice(2) }),
    )
    // Todos terminan en 1000, pero Zoe llegó a tocar 1100: el desempate del
    // tier la pone arriba, aunque por orden alfabético vaya última.
    const eloRows: SeasonEloRow[] = matches.flatMap((m, k) =>
      ids.map((userId) => ({ matchId: m.id, userId, eloBefore: 1000, eloTeamDelta: 0, eloPicaDelta: 0, eloAfter: k === 0 && userId === 'p1' ? 1100 : 1000 })),
    )
    const { standings } = computeSeasonSummary(matches, eloRows, users)
    expect(standings[0]).toMatchObject({ name: 'Zoe', tier: 1 })
    expect(standings.map((s) => s.tier)).toEqual([1, 2, 3, 4, 5])
  })

  it('calibrating en standings se basa en partidos de ESTA temporada, no en el total', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01' }),
      match({ id: 'm2', playedAt: '2026-01-02' }),
      match({ id: 'm3', playedAt: '2026-01-03' }),
      match({ id: 'm4', playedAt: '2026-01-04' }),
      match({ id: 'm5', playedAt: '2026-01-05' }),
    ]
    const eloRows: SeasonEloRow[] = matches.flatMap((m) => [
      { matchId: m.id, userId: 'a', eloBefore: 1000, eloTeamDelta: 10, eloPicaDelta: 0, eloAfter: 1010 },
      { matchId: m.id, userId: 'b', eloBefore: 1000, eloTeamDelta: -10, eloPicaDelta: 0, eloAfter: 990 },
    ])
    // "a" y "b" jugaron los mismos 5 partidos (= CALIBRATION_GAMES): ya no
    // están calibrando. Si hubiera sido el cuarto, todavía sí.
    const summary = computeSeasonSummary(matches, eloRows, USERS)
    expect(summary.standings.find((s) => s.userId === 'a')?.calibrating).toBe(false)
    const summaryConCuatro = computeSeasonSummary(matches.slice(0, 4), eloRows, USERS)
    expect(summaryConCuatro.standings.find((s) => s.userId === 'a')?.calibrating).toBe(true)
  })

  it('el pico de Elo puede no ser el final (toma el máximo visto en el camino)', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01' }),
      match({ id: 'm2', playedAt: '2026-02-01', teamAPlayerIds: ['b'], teamBPlayerIds: ['a'] }),
    ]
    const eloRows: SeasonEloRow[] = [
      { matchId: 'm1', userId: 'a', eloBefore: 1000, eloTeamDelta: 100, eloPicaDelta: 0, eloAfter: 1100 },
      { matchId: 'm1', userId: 'b', eloBefore: 1000, eloTeamDelta: -100, eloPicaDelta: 0, eloAfter: 900 },
      { matchId: 'm2', userId: 'b', eloBefore: 900, eloTeamDelta: 30, eloPicaDelta: 0, eloAfter: 930 },
      { matchId: 'm2', userId: 'a', eloBefore: 1100, eloTeamDelta: -30, eloPicaDelta: 0, eloAfter: 1070 },
    ]
    const summary = computeSeasonSummary(matches, eloRows, USERS)
    expect(summary.peakElo).toEqual({ userId: 'a', name: 'Ana', value: 1100 })
  })

  it('la mejor racha se calcula solo con los partidos de la temporada', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01' }),
      match({ id: 'm2', playedAt: '2026-01-02' }),
      match({ id: 'm3', playedAt: '2026-01-03' }),
    ]
    const eloRows: SeasonEloRow[] = matches.map((m) => ({
      matchId: m.id,
      userId: 'a',
      eloBefore: 1000,
      eloTeamDelta: 10,
      eloPicaDelta: 0,
      eloAfter: 1010,
    }))
    const summary = computeSeasonSummary(matches, eloRows, USERS)
    expect(summary.bestStreak).toEqual({ userId: 'a', name: 'Ana', value: 3 })
  })

  it('mi evolución son solo mis propias filas de Elo, en orden', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01' }),
      match({ id: 'm2', playedAt: '2026-02-01' }),
    ]
    const eloRows: SeasonEloRow[] = [
      { matchId: 'm1', userId: 'a', eloBefore: 1000, eloTeamDelta: 10, eloPicaDelta: 0, eloAfter: 1010 },
      { matchId: 'm1', userId: 'b', eloBefore: 1000, eloTeamDelta: -10, eloPicaDelta: 0, eloAfter: 990 },
      { matchId: 'm2', userId: 'a', eloBefore: 1010, eloTeamDelta: 10, eloPicaDelta: 0, eloAfter: 1020 },
      { matchId: 'm2', userId: 'b', eloBefore: 990, eloTeamDelta: -10, eloPicaDelta: 0, eloAfter: 980 },
    ]
    const summary = computeSeasonSummary(matches, eloRows, USERS, 'a')
    expect(summary.myEvolution).toEqual([
      { playedAt: '2026-01-01', eloAfter: 1010 },
      { playedAt: '2026-02-01', eloAfter: 1020 },
    ])
  })

  it('sin partidos, todo queda vacío/null sin explotar', () => {
    const summary = computeSeasonSummary([], [], USERS, 'a')
    expect(summary.standings).toEqual([])
    expect(summary.champion).toBeNull()
    expect(summary.peakElo).toBeNull()
    expect(summary.bestStreak).toBeNull()
    expect(summary.mostActive).toBeNull()
    expect(summary.mostImproved).toBeNull()
    expect(summary.bestWinRate).toBeNull()
    expect(summary.mostWins).toBeNull()
    expect(summary.myEvolution).toEqual([])
    expect(summary.myStats).toBeNull()
    expect(summary.myNemesis).toBeNull()
    expect(summary.myFavoriteVictim).toBeNull()
  })

  it('el más activo es quien jugó más partidos, gane o pierda', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'], winner: 'B' }),
      match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a'], teamBPlayerIds: ['d'], winner: 'B' }),
      match({ id: 'm3', playedAt: '2026-01-03', teamAPlayerIds: ['b'], teamBPlayerIds: ['c'], winner: 'A' }),
    ]
    const summary = computeSeasonSummary(matches, [], USERS)
    // "a" perdió sus 2 partidos pero jugó más que cualquier otro.
    expect(summary.mostActive).toEqual({ userId: 'a', name: 'Ana', played: 2 })
  })

  it('el que más mejoró compara el Elo final contra el de ANTES del primer partido del año', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'] }),
      match({ id: 'm2', playedAt: '2026-02-01', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'] }),
    ]
    const eloRows: SeasonEloRow[] = [
      // "a" arrancó el año en 1000 y terminó en 1040: +40.
      { matchId: 'm1', userId: 'a', eloBefore: 1000, eloTeamDelta: 20, eloPicaDelta: 0, eloAfter: 1020 },
      { matchId: 'm1', userId: 'b', eloBefore: 1000, eloTeamDelta: -20, eloPicaDelta: 0, eloAfter: 980 },
      { matchId: 'm2', userId: 'a', eloBefore: 1020, eloTeamDelta: 20, eloPicaDelta: 0, eloAfter: 1040 },
      // "c" arrancó en 1200 (ya venía de otra racha) y cayó a 1180: -20, no
      // puede ganarle a "a" aunque su Elo absoluto siga siendo más alto.
      { matchId: 'm2', userId: 'c', eloBefore: 1200, eloTeamDelta: -20, eloPicaDelta: 0, eloAfter: 1180 },
    ]
    const summary = computeSeasonSummary(matches, eloRows, USERS)
    expect(summary.mostImproved).toEqual({ userId: 'a', name: 'Ana', eloGain: 40 })
  })

  it('mejor rendimiento: % de victorias más alto, con un mínimo de partidos jugados', () => {
    const matches: SeasonMatchRow[] = [
      // "a" juega 5 partidos (= CALIBRATION_GAMES) y gana los 5: 100%.
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'], winner: 'A' }),
      match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'], winner: 'A' }),
      match({ id: 'm3', playedAt: '2026-01-03', teamAPlayerIds: ['a'], teamBPlayerIds: ['d'], winner: 'A' }),
      match({ id: 'm4', playedAt: '2026-01-04', teamAPlayerIds: ['a'], teamBPlayerIds: ['d'], winner: 'A' }),
      match({ id: 'm5', playedAt: '2026-01-05', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'], winner: 'A' }),
      // "b" gana su único partido (100% también), pero con un solo
      // partido jugado no alcanza el mínimo para competir.
      match({ id: 'm6', playedAt: '2026-01-06', teamAPlayerIds: ['b'], teamBPlayerIds: ['d'], winner: 'A' }),
    ]
    const summary = computeSeasonSummary(matches, [], USERS)
    expect(summary.bestWinRate).toEqual({ userId: 'a', name: 'Ana', played: 5, won: 5, winRate: 1 })
  })

  it('más victorias es quien ganó más partidos en total, sin mínimo de muestra', () => {
    const matches: SeasonMatchRow[] = [
      // "a" gana 3 de 4.
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'], winner: 'A' }),
      match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'], winner: 'A' }),
      match({ id: 'm3', playedAt: '2026-01-03', teamAPlayerIds: ['a'], teamBPlayerIds: ['d'], winner: 'A' }),
      match({ id: 'm4', playedAt: '2026-01-04', teamAPlayerIds: ['a'], teamBPlayerIds: ['d'], winner: 'B' }),
      // "b" gana sus 2 únicos partidos (100%, mejor tasa que "a"), pero
      // "a" tiene más victorias en total: son datos distintos.
      match({ id: 'm5', playedAt: '2026-01-05', teamAPlayerIds: ['b'], teamBPlayerIds: ['d'], winner: 'A' }),
      match({ id: 'm6', playedAt: '2026-01-06', teamAPlayerIds: ['b'], teamBPlayerIds: ['d'], winner: 'A' }),
    ]
    const summary = computeSeasonSummary(matches, [], USERS)
    expect(summary.mostWins).toEqual({ userId: 'a', name: 'Ana', won: 3 })
  })

  describe('tu verdugo / tu víctima favorita', () => {
    it('el verdugo es el rival con peor rendimiento tuyo, la víctima el de mejor, con mínimo de enfrentamientos', () => {
      const matches: SeasonMatchRow[] = [
        // a pierde las 2 veces contra b.
        match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'], winner: 'B' }),
        match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'], winner: 'B' }),
        // a le gana las 2 veces a c.
        match({ id: 'm3', playedAt: '2026-01-03', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'], winner: 'A' }),
        match({ id: 'm4', playedAt: '2026-01-04', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'], winner: 'A' }),
        // a le gana una sola vez a d: no alcanza el mínimo para competir.
        match({ id: 'm5', playedAt: '2026-01-05', teamAPlayerIds: ['a'], teamBPlayerIds: ['d'], winner: 'A' }),
      ]
      const summary = computeSeasonSummary(matches, [], USERS, 'a')
      expect(summary.myNemesis).toEqual({ rivalId: 'b', rivalName: 'Beto', played: 2, won: 0, lost: 2 })
      expect(summary.myFavoriteVictim).toEqual({ rivalId: 'c', rivalName: 'Cata', played: 2, won: 2, lost: 0 })
    })

    it('null si ningún rival llega al mínimo de enfrentamientos', () => {
      const matches: SeasonMatchRow[] = [
        match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'], winner: 'A' }),
        match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'], winner: 'B' }),
      ]
      const summary = computeSeasonSummary(matches, [], USERS, 'a')
      expect(summary.myNemesis).toBeNull()
      expect(summary.myFavoriteVictim).toBeNull()
    })
  })

  describe('myStats (tus números de la temporada)', () => {
    it('cuenta partidos jugados/ganados/perdidos y compañeros/rivales distintos', () => {
      const matches: SeasonMatchRow[] = [
        // a y b vs c: ganan a y b.
        match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a', 'b'], teamBPlayerIds: ['c'], winner: 'A' }),
        // a y d vs c: gana c (pierde a).
        match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a', 'd'], teamBPlayerIds: ['c'], winner: 'B' }),
      ]
      const eloRows: SeasonEloRow[] = []
      const summary = computeSeasonSummary(matches, eloRows, USERS, 'a')
      expect(summary.myStats).toEqual({
        played: 2,
        won: 1,
        lost: 1,
        winRate: 0.5,
        teammatesCount: 2, // b y d, sin repetir ni contarse a sí mismo
        rivalsCount: 1, // c, una sola vez aunque jugó los dos partidos
      })
    })

    it('es null si el usuario no jugó ningún partido esta temporada', () => {
      const matches: SeasonMatchRow[] = [match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['b'], teamBPlayerIds: ['c'] })]
      const summary = computeSeasonSummary(matches, [], USERS, 'a')
      expect(summary.myStats).toBeNull()
    })
  })
})

describe('computeFunFacts', () => {
  it('totales de puntos, horas y partidos entre todos', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01', scoreA: 15, scoreB: 10, durationSeconds: 600 }),
      match({ id: 'm2', playedAt: '2026-01-02', scoreA: 15, scoreB: 7, durationSeconds: 900 }),
    ]
    const facts = computeFunFacts(matches, [], USERS)
    expect(facts.totalMatches).toBe(2)
    expect(facts.totalPoints).toBe(47) // 15+10+15+7
    expect(facts.totalDurationSeconds).toBe(1500)
    expect(facts.totalDurationEstimated).toBe(false)
  })

  it('a los partidos sin duración les pone 1 h 15 y avisa que es aproximado', () => {
    const facts = computeFunFacts(
      [match({ id: 'm1', playedAt: '2026-01-01', durationSeconds: 3600 }), match({ id: 'm2', playedAt: '2026-01-02' })],
      [],
      USERS,
    )
    expect(facts.totalDurationSeconds).toBe(3600 + 75 * 60)
    expect(facts.totalDurationEstimated).toBe(true)
  })

  it('el mes con más partidos y la noche con más partidos de una sola tanda', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-05T20:00:00Z' }),
      match({ id: 'm2', playedAt: '2026-01-05T21:00:00Z' }),
      match({ id: 'm3', playedAt: '2026-01-20T20:00:00Z' }),
      match({ id: 'm4', playedAt: '2026-03-01T20:00:00Z' }),
    ]
    const facts = computeFunFacts(matches, [], USERS)
    // Enero (mes 0, getUTCMonth) tiene 3 partidos contra 1 de marzo.
    expect(facts.busiestMonth).toEqual({ month: 0, count: 3 })
    // El 5 de enero tiene 2 partidos el mismo día, más que cualquier otro.
    expect(facts.busiestDay).toEqual({ date: '2026-01-05', count: 2 })
  })

  it('el clásico del año es el cruce más repetido entre dos personas puntuales', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'] }),
      match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'] }),
      match({ id: 'm3', playedAt: '2026-01-03', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'] }),
      match({ id: 'm4', playedAt: '2026-01-04', teamAPlayerIds: ['c'], teamBPlayerIds: ['d'] }),
    ]
    const facts = computeFunFacts(matches, [], USERS)
    expect(facts.clasico).toEqual({ playerAId: 'a', playerAName: 'Ana', playerBId: 'b', playerBName: 'Beto', timesFaced: 3 })
  })

  it('el clásico en 3v3 cuenta cada cruce de lados opuestos, no el partido entero', () => {
    const matches: SeasonMatchRow[] = [
      // a vs b se cruzan acá (y también a-d, c-b, c-d), pero a-b es el único repetido.
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a', 'c'], teamBPlayerIds: ['b', 'd'] }),
      match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'] }),
    ]
    const facts = computeFunFacts(matches, [], USERS)
    expect(facts.clasico).toEqual({ playerAId: 'a', playerAName: 'Ana', playerBId: 'b', playerBName: 'Beto', timesFaced: 2 })
  })

  it('el equipo que más jugó junto es por frecuencia, no por rendimiento', () => {
    const matches: SeasonMatchRow[] = [
      // a+b juegan juntos 2 veces y pierden las 2 (no importa: es frecuencia, no récord).
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a', 'b'], teamBPlayerIds: ['c'], winner: 'B' }),
      match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a', 'b'], teamBPlayerIds: ['c'], winner: 'B' }),
      // c+d juegan juntos una sola vez.
      match({ id: 'm3', playedAt: '2026-01-03', teamAPlayerIds: ['c', 'd'], teamBPlayerIds: ['a'], winner: 'A' }),
    ]
    const facts = computeFunFacts(matches, [], USERS)
    expect(facts.mostPlayedTeam).toEqual({ playerIds: ['a', 'b'], playerNames: ['Ana', 'Beto'], played: 2 })
  })

  it('mejor equipo: grupo exacto de compañeros con mejor rendimiento, con mínimo de partidos juntos', () => {
    const matches: SeasonMatchRow[] = [
      // a+b juegan juntos 3 veces y ganan las 3.
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a', 'b'], teamBPlayerIds: ['c'], winner: 'A' }),
      match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a', 'b'], teamBPlayerIds: ['d'], winner: 'A' }),
      match({ id: 'm3', playedAt: '2026-01-03', teamAPlayerIds: ['a', 'b'], teamBPlayerIds: ['c'], winner: 'A' }),
      // c+d juegan juntos una sola vez y ganan: no alcanza el mínimo.
      match({ id: 'm4', playedAt: '2026-01-04', teamAPlayerIds: ['c', 'd'], teamBPlayerIds: ['a'], winner: 'A' }),
    ]
    const facts = computeFunFacts(matches, [], USERS)
    expect(facts.bestTeam).toEqual({
      playerIds: ['a', 'b'],
      playerNames: ['Ana', 'Beto'],
      played: 3,
      won: 3,
      winRate: 1,
    })
  })

  it('mejor equipo en 3v3 cuenta el trío entero, no cada par de 2 por separado', () => {
    const matches: SeasonMatchRow[] = [
      // a+b+c juegan juntos (como trío) 3 veces y ganan las 3.
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a', 'b', 'c'], teamBPlayerIds: ['d'], winner: 'A' }),
      match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a', 'b', 'c'], teamBPlayerIds: ['d'], winner: 'A' }),
      // Se guarda como team_b esta vez (mismo trío, orden de ids distinto): tiene que seguir sumando al mismo grupo.
      match({ id: 'm3', playedAt: '2026-01-03', teamAPlayerIds: ['d'], teamBPlayerIds: ['c', 'a', 'b'], winner: 'B' }),
      // a+b (sin c) juegan 3 veces y pierden las 3: un par de ese trío no
      // alcanza para que el trío cuente como si fuera "a+b" sueltos.
      match({ id: 'm4', playedAt: '2026-01-04', teamAPlayerIds: ['a', 'b'], teamBPlayerIds: ['d'], winner: 'B' }),
      match({ id: 'm5', playedAt: '2026-01-05', teamAPlayerIds: ['a', 'b'], teamBPlayerIds: ['d'], winner: 'B' }),
      match({ id: 'm6', playedAt: '2026-01-06', teamAPlayerIds: ['a', 'b'], teamBPlayerIds: ['d'], winner: 'B' }),
    ]
    const facts = computeFunFacts(matches, [], USERS)
    expect(facts.bestTeam).toEqual({
      playerIds: ['a', 'b', 'c'],
      playerNames: ['Ana', 'Beto', 'Cata'],
      played: 3,
      won: 3,
      winRate: 1,
    })
  })

  it('el batacazo es el mayor salto de Elo en un solo partido ganado', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'], winner: 'A' }),
      match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['c'], teamBPlayerIds: ['d'], winner: 'B', scoreA: 5, scoreB: 15 }),
    ]
    const eloRows: SeasonEloRow[] = [
      { matchId: 'm1', userId: 'a', eloBefore: 1000, eloTeamDelta: 15, eloPicaDelta: 0, eloAfter: 1015 },
      { matchId: 'm1', userId: 'b', eloBefore: 1000, eloTeamDelta: -15, eloPicaDelta: 0, eloAfter: 985 },
      { matchId: 'm2', userId: 'c', eloBefore: 800, eloTeamDelta: -41, eloPicaDelta: 0, eloAfter: 759 },
      { matchId: 'm2', userId: 'd', eloBefore: 1300, eloTeamDelta: 41, eloPicaDelta: 0, eloAfter: 1341 },
    ]
    const facts = computeFunFacts(matches, eloRows, USERS)
    expect(facts.biggestUpset).toEqual({
      matchId: 'm2',
      playedAt: '2026-01-02',
      winnerNames: ['Dani'],
      winnerTiers: [null],
      loserNames: ['Cata'],
      loserTiers: [null],
      scoreWinner: 15,
      scoreLoser: 5,
      eloSwing: 41,
    })
  })

  it('el batacazo dice el tier que tenía cada uno ANTES de ese partido, no el de ahora', () => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5']
    const users = [...ids, 'nuevo'].map((id) => ({ id, name: id }))
    const teams = { teamAPlayerIds: ['p1', 'p2'], teamBPlayerIds: ['p3', 'p4', 'p5'] }
    const matches = [1, 2, 3, 4, 5].map((n) => match({ id: `m${n}`, playedAt: `2026-01-0${n}`, ...teams }))
    // Antes del batacazo p1 era el mejor y p5 el peor; ahí p5 pasa a ser el
    // mejor. "nuevo" todavía estaba calibrando.
    matches.push(match({ id: 'm6', playedAt: '2026-01-06', teamAPlayerIds: ['p1', 'p2'], teamBPlayerIds: ['p5', 'nuevo'], winner: 'B' }))
    matches.push(match({ id: 'm7', playedAt: '2026-01-07', ...teams }))
    const row = (matchId: string, userId: string, eloTeamDelta: number, eloAfter: number): SeasonEloRow => ({
      matchId, userId, eloBefore: eloAfter - eloTeamDelta, eloTeamDelta, eloPicaDelta: 0, eloAfter,
    })
    const eloRows = [
      ...matches.slice(0, 5).flatMap((m) => ids.map((id, i) => row(m.id, id, 0, 1050 - i * 10))),
      row('m6', 'p1', -90, 960), row('m6', 'p2', -90, 950), row('m6', 'p5', 90, 1100), row('m6', 'nuevo', 90, 1090),
      row('m7', 'p1', 1, 961),
    ]
    const { biggestUpset } = computeFunFacts(matches, eloRows, users)
    expect(biggestUpset).toMatchObject({
      matchId: 'm6',
      winnerNames: ['p5', 'nuevo'],
      winnerTiers: [5, null],
      loserNames: ['p1', 'p2'],
      loserTiers: [1, 2],
    })
  })

  it('el más social es quien enfrentó a más rivales DISTINTOS, no quien más jugó', () => {
    const matches: SeasonMatchRow[] = [
      // "a" juega 3 veces, pero siempre contra "b": un solo rival distinto.
      match({ id: 'm1', playedAt: '2026-01-01', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'] }),
      match({ id: 'm2', playedAt: '2026-01-02', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'] }),
      match({ id: 'm3', playedAt: '2026-01-03', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'] }),
      // "c" juega 2 veces, contra 2 rivales distintos.
      match({ id: 'm4', playedAt: '2026-01-04', teamAPlayerIds: ['c'], teamBPlayerIds: ['d'] }),
      match({ id: 'm5', playedAt: '2026-01-05', teamAPlayerIds: ['c'], teamBPlayerIds: ['e'] }),
    ]
    const facts = computeFunFacts(matches, [], [...USERS, { id: 'e', name: 'Emi' }])
    expect(facts.mostSocial).toEqual({ userId: 'c', name: 'Cata', rivalsCount: 2 })
  })

  it('partido más largo y más corto, ignorando los que no tienen duración', () => {
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01', durationSeconds: null }),
      match({ id: 'm2', playedAt: '2026-01-02', durationSeconds: 1800, teamAPlayerNames: ['Medio'] }),
      match({ id: 'm3', playedAt: '2026-01-03', durationSeconds: 4500, teamAPlayerNames: ['Largo'] }),
      match({ id: 'm4', playedAt: '2026-01-04', durationSeconds: 300, teamAPlayerNames: ['Corto'] }),
    ]
    const facts = computeFunFacts(matches, [], USERS)
    expect(facts.longestMatch?.matchId).toBe('m3')
    expect(facts.longestMatch?.durationSeconds).toBe(4500)
    expect(facts.shortestMatch?.matchId).toBe('m4')
    expect(facts.shortestMatch?.durationSeconds).toBe(300)
  })

  it('pica-pica: total jugado (ignorando 0 a 0) y la paliza (mayor diferencia)', () => {
    const rounds = (aId: string, bId: string, scoreA: number, scoreB: number) => [
      { duels: [{ aId, bId, aName: 'x', bName: 'y', scoreA, scoreB }] },
    ]
    const matches: SeasonMatchRow[] = [
      match({ id: 'm1', playedAt: '2026-01-01', picaPicaRounds: rounds('a', 'b', 12, 10) }), // margen 2
      match({ id: 'm2', playedAt: '2026-01-02', picaPicaRounds: rounds('c', 'd', 20, 2) }), // margen 18
      // 0 a 0: no se llegó a jugar, no cuenta para el total ni para el margen.
      match({ id: 'm3', playedAt: '2026-01-03', picaPicaRounds: rounds('a', 'c', 0, 0) }),
    ]
    const facts = computeFunFacts(matches, [], USERS)
    expect(facts.totalPicaPicaDuels).toBe(2)
    expect(facts.biggestPicaPicaMargin).toEqual({
      matchId: 'm2',
      playedAt: '2026-01-02',
      winnerId: 'c',
      winnerName: 'Cata',
      loserId: 'd',
      loserName: 'Dani',
      scoreWinner: 20,
      scoreLoser: 2,
      margin: 18,
    })
  })

  it('sin partidos, todo queda vacío/null/0 sin explotar', () => {
    const facts = computeFunFacts([], [], USERS)
    expect(facts.totalMatches).toBe(0)
    expect(facts.totalPoints).toBe(0)
    expect(facts.totalDurationSeconds).toBe(0)
    expect(facts.busiestMonth).toBeNull()
    expect(facts.busiestDay).toBeNull()
    expect(facts.clasico).toBeNull()
    expect(facts.mostPlayedTeam).toBeNull()
    expect(facts.mostSocial).toBeNull()
    expect(facts.bestTeam).toBeNull()
    expect(facts.longestMatch).toBeNull()
    expect(facts.shortestMatch).toBeNull()
    expect(facts.biggestUpset).toBeNull()
    expect(facts.totalPicaPicaDuels).toBe(0)
    expect(facts.biggestPicaPicaMargin).toBeNull()
  })
})

describe('computePodium', () => {
  const standing = (userId: string, elo: number, calibrating = false) => ({ userId, name: userId, elo, tier: null, calibrating })

  it('quien jugó menos de 5 en el año no ocupa puesto ni cuenta', () => {
    const result = computePodium([standing('a', 1200, true), standing('b', 1100), standing('c', 1050), standing('d', 1000), standing('e', 950)])
    expect(result.of).toBe(4)
    expect(result.top.map((t) => t.userId)).toEqual(['b', 'c', 'd'])
  })
})
