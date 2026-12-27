import { describe, expect, it } from 'vitest'
import { computeTierRanges } from './tierRanges'

describe('computeTierRanges', () => {
  it('va del último al primero de cada tier y no cuenta a los que están en calibración', () => {
    const ranges = computeTierRanges([
      { elo_rating: 1121, eloTier: 1 },
      { elo_rating: 1076, eloTier: 1 },
      { elo_rating: 1095, eloTier: 1 },
      { elo_rating: 1069, eloTier: 2 },
      { elo_rating: 1300, eloTier: null },
    ])
    expect(ranges[0]).toEqual({ tier: 1, range: { min: 1076, max: 1121, players: 3 } })
    expect(ranges[1]).toEqual({ tier: 2, range: { min: 1069, max: 1069, players: 1 } })
  })

  it('siempre devuelve los cinco, aunque alguno esté vacío', () => {
    expect(computeTierRanges([]).map((r) => [r.tier, r.range])).toEqual([1, 2, 3, 4, 5].map((t) => [t, null]))
  })
})
