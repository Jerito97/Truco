import type { Tier } from '../../api/_lib/tier'

export interface TierRange {
  tier: Tier
  // null si en ese tier no hay nadie (pasa con menos de 5 jugadores ya calibrados).
  range: { min: number; max: number; players: number } | null
}

// Entre qué Elo y qué Elo está hoy cada tier. No son bandas fijas: el tier sale
// de comparar al grupo entre sí (ver api/_lib/tier.ts), así que el rango es el
// del último y el primero de los que están ahí ahora.
export function computeTierRanges(players: { elo_rating: number; eloTier: Tier | null }[]): TierRange[] {
  return ([1, 2, 3, 4, 5] as const).map((tier) => {
    const elos = players.filter((p) => p.eloTier === tier).map((p) => p.elo_rating)
    if (elos.length === 0) return { tier, range: null }
    return { tier, range: { min: Math.min(...elos), max: Math.max(...elos), players: elos.length } }
  })
}
