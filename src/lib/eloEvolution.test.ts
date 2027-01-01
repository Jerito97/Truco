import { describe, expect, it } from 'vitest'
import { buildEloEvolution, currentElo, currentSeasonMatches, peakElo } from './eloEvolution'
import type { FinishedMatch } from '../types'

function match(overrides: Partial<FinishedMatch> & { id: string }): FinishedMatch {
  return {
    played_at: '2026-01-01T00:00:00Z',
    team_a_name: 'A',
    team_b_name: 'B',
    team_a_player_ids: [],
    team_b_player_ids: [],
    team_a_player_names: [],
    team_b_player_names: [],
    score_a: 30,
    score_b: 0,
    winner: 'A',
    pica_pica_played: false,
    pica_pica_total_a: 0,
    pica_pica_total_b: 0,
    pica_pica_rounds: [],
    duration_seconds: null,
    score_events: [],
    elo: [],
    ...overrides,
  }
}

describe('buildEloEvolution', () => {
  it('da vuelta el orden (más nuevo primero -> cronológico) y solo toma las filas de ese jugador', () => {
    const matches = [
      match({
        id: 'm3',
        played_at: '2026-01-03',
        team_a_player_ids: ['a'],
        team_a_player_names: ['Ana'],
        team_b_player_ids: ['c'],
        team_b_player_names: ['Cata'],
        score_a: 15,
        score_b: 10,
        winner: 'A',
        elo: [{ user_id: 'a', elo_before: 1010, elo_team_delta: 6, elo_pica_delta: 0, elo_after: 1016 }],
      }),
      match({
        id: 'm2',
        played_at: '2026-01-02',
        team_a_player_ids: ['b'],
        team_a_player_names: ['Beto'],
        team_b_player_ids: ['a'],
        team_b_player_names: ['Ana'],
        score_a: 5,
        score_b: 15,
        winner: 'B',
        elo: [{ user_id: 'a', elo_before: 1000, elo_team_delta: 10, elo_pica_delta: 0, elo_after: 1010 }],
      }),
      match({ id: 'm1', played_at: '2026-01-01', elo: [] }),
    ]
    expect(buildEloEvolution(matches, 'a')).toEqual([
      { playedAt: '2026-01-02', eloAfter: 1010, rivalName: 'Beto', scoreSelf: 15, scoreRival: 5, won: true },
      { playedAt: '2026-01-03', eloAfter: 1016, rivalName: 'Cata', scoreSelf: 15, scoreRival: 10, won: true },
    ])
  })

  it('sin partidos con Elo de ese jugador, devuelve una lista vacía', () => {
    expect(buildEloEvolution([match({ id: 'm1' })], 'a')).toEqual([])
  })
})

describe('currentElo / peakElo', () => {
  it('el actual es el último punto, el pico es el máximo de toda la serie', () => {
    const points = [
      { playedAt: '2026-01-01', eloAfter: 1000 },
      { playedAt: '2026-01-02', eloAfter: 1040 },
      { playedAt: '2026-01-03', eloAfter: 1020 },
    ]
    expect(currentElo(points)).toBe(1020)
    expect(peakElo(points)).toBe(1040)
  })

  it('sin puntos, los dos dan null', () => {
    expect(currentElo([])).toBeNull()
    expect(peakElo([])).toBeNull()
  })
})

describe('currentSeasonMatches', () => {
  it('deja solo la temporada actual, con el corte a las 0 de Argentina', () => {
    const matches = [
      match({ id: 'enero', played_at: '2027-01-01T03:00:00Z' }),
      match({ id: 'nochevieja', played_at: '2027-01-01T02:59:00Z' }),
      match({ id: 'viejo', played_at: '2026-08-01T00:00:00Z' }),
    ]
    expect(currentSeasonMatches(matches, new Date('2027-01-05T12:00:00Z')).map((m) => m.id)).toEqual(['enero'])
  })
})
