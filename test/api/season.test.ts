import { describe, expect, it } from 'vitest'
import { computeSeasonSummary, type SeasonEloRow, type SeasonMatchRow } from '../../api/_lib/season.js'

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
    winner: 'A',
    scoreA: 15,
    scoreB: 5,
    picaPicaRounds: [],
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
    const summary = computeSeasonSummary(matches, eloRows, USERS)
    expect(summary.biggestUpset).toEqual({
      matchId: 'm2',
      playedAt: '2026-01-02',
      winnerNames: ['Dani'],
      winnerTier: 1,
      loserNames: ['Cata'],
      loserTier: 5,
      scoreWinner: 15,
      scoreLoser: 5,
      eloSwing: 41,
    })
  })

  it('la paliza del año es el duelo con mayor diferencia de puntos, no quien más Elo sumó', () => {
    const rounds = (aId: string, bId: string, scoreA: number, scoreB: number) => [
      { duels: [{ aId, bId, aName: 'x', bName: 'y', scoreA, scoreB }] },
    ]
    const matches: SeasonMatchRow[] = [
      // a le gana a b por 2 (margen chico), pero con mucho Elo en juego.
      match({ id: 'm1', playedAt: '2026-01-01', picaPicaRounds: rounds('a', 'b', 12, 10) }),
      // c le gana a d por 18 (la paliza real), con poco Elo en juego.
      match({ id: 'm2', playedAt: '2026-01-02', picaPicaRounds: rounds('c', 'd', 20, 2) }),
    ]
    const eloRows: SeasonEloRow[] = [
      { matchId: 'm1', userId: 'a', eloBefore: 1000, eloTeamDelta: 0, eloPicaDelta: 40, eloAfter: 1040 },
      { matchId: 'm1', userId: 'b', eloBefore: 1000, eloTeamDelta: 0, eloPicaDelta: -40, eloAfter: 960 },
      { matchId: 'm2', userId: 'c', eloBefore: 1000, eloTeamDelta: 0, eloPicaDelta: 15, eloAfter: 1015 },
      { matchId: 'm2', userId: 'd', eloBefore: 1000, eloTeamDelta: 0, eloPicaDelta: -15, eloAfter: 985 },
    ]
    const summary = computeSeasonSummary(matches, eloRows, USERS)
    expect(summary.biggestPicaPicaBlowout).toEqual({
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

  it('ignora duelos 0 a 0 (no se llegaron a jugar) para la paliza del año', () => {
    const rounds = [{ duels: [{ aId: 'a', bId: 'b', aName: 'x', bName: 'y', scoreA: 0, scoreB: 0 }] }]
    const matches: SeasonMatchRow[] = [match({ id: 'm1', playedAt: '2026-01-01', picaPicaRounds: rounds })]
    const eloRows: SeasonEloRow[] = [
      { matchId: 'm1', userId: 'a', eloBefore: 1000, eloTeamDelta: 15, eloPicaDelta: 0, eloAfter: 1015 },
      { matchId: 'm1', userId: 'b', eloBefore: 1000, eloTeamDelta: -15, eloPicaDelta: 0, eloAfter: 985 },
    ]
    const summary = computeSeasonSummary(matches, eloRows, USERS)
    expect(summary.biggestPicaPicaBlowout).toBeNull()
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
    expect(summary.biggestUpset).toBeNull()
    expect(summary.biggestPicaPicaBlowout).toBeNull()
    expect(summary.myEvolution).toEqual([])
    expect(summary.myStats).toBeNull()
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
