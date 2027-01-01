import { describe, expect, it } from 'vitest'
import { seasonPending, sortRows, type LeaderboardEntry } from './RankingScreen'

function entry(overrides: Partial<LeaderboardEntry> & { id: string }): LeaderboardEntry {
  return {
    name: overrides.id,
    played: 10,
    won: 5,
    streak: 0,
    elo_rating: 1000,
    eloTier: 3,
    previousTier: null,
    calibrating: false,
    ...overrides,
  }
}

describe('sortRows - elo', () => {
  it('ordena por Elo descendente', () => {
    const rows = [entry({ id: 'a', elo_rating: 980 }), entry({ id: 'b', elo_rating: 1120 }), entry({ id: 'c', elo_rating: 1000 })]
    expect(sortRows(rows, 'elo').map((r) => r.id)).toEqual(['b', 'c', 'a'])
  })

  it('a igual Elo, desempata por % de victorias', () => {
    const rows = [
      entry({ id: 'a', elo_rating: 1000, played: 10, won: 3 }),
      entry({ id: 'b', elo_rating: 1000, played: 10, won: 7 }),
    ]
    expect(sortRows(rows, 'elo').map((r) => r.id)).toEqual(['b', 'a'])
  })

  it('a igual Elo y %, desempata por partidos jugados y después por nombre', () => {
    const rows = [
      entry({ id: 'a', name: 'Zoe', elo_rating: 1000, played: 10, won: 5 }),
      entry({ id: 'b', name: 'Ana', elo_rating: 1000, played: 20, won: 10 }),
      entry({ id: 'c', name: 'Bruno', elo_rating: 1000, played: 10, won: 5 }),
    ]
    expect(sortRows(rows, 'elo').map((r) => r.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('seasonPending', () => {
  it('todos en 1000: la temporada no arrancó, no hay puestos', () => {
    expect(seasonPending([{ elo_rating: 1000 }, { elo_rating: 1000 }])).toBe(true)
  })

  it('con un partido jugado ya hay puestos, aunque casi todos sigan en 1000', () => {
    expect(seasonPending([{ elo_rating: 1016 }, { elo_rating: 1000 }, { elo_rating: 984 }])).toBe(false)
  })

  it('un ranking vacío no es una temporada por arrancar', () => {
    expect(seasonPending([])).toBe(false)
  })
})
