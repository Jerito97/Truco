// Tier relativo al resto del grupo (no por banda fija de Elo): se reparte a
// los jugadores en 5 bloques de tamaño lo más parejo posible según cómo
// quedan ordenados entre sí. Por eso es un cálculo de TODOS los jugadores a
// la vez, no uno por jugador suelto — y por eso se recalcula y se guarda
// (ver api/_lib/eloRecompute.ts) en vez de derivarse al toque como
// eloTierFromRating: alguien puede cambiar de tier sin haber jugado, porque
// se movieron los demás.

import { CALIBRATION_GAMES } from './elo.js'

export type Tier = 1 | 2 | 3 | 4 | 5

export interface TierPlayerInput {
  userId: string
  elo: number
  peakElo: number
  matchesWon: number
  matchesPlayed: number
  // Fecha (ISO) del partido en que alcanzó su Elo actual: el último
  // desempate, "quién llegó primero".
  eloReachedAt: string
}

export interface TierResult {
  userId: string
  // null: todavía no llegó a CALIBRATION_GAMES partidos ("En calibración"),
  // no ocupa lugar en ningún tier.
  tier: Tier | null
}

// Cuando la cantidad de jugadores no es múltiplo de 5, los que sobran van a
// los tiers del medio primero: 3, después 2, después 4, después 1, y por
// último 5. Con 3 jugadores, por ejemplo, ocupa los tiers 2, 3 y 4 (en ese
// orden de prioridad, los primeros 3 sobrantes de un total de 0 base).
const EXTRA_TIER_PRIORITY: Tier[] = [3, 2, 4, 1, 5]

export function computeTiers(players: TierPlayerInput[]): TierResult[] {
  const eligible = players.filter((p) => p.matchesPlayed >= CALIBRATION_GAMES)
  const calibrating = players.filter((p) => p.matchesPlayed < CALIBRATION_GAMES)

  const sorted = [...eligible].sort(
    (a, b) =>
      b.elo - a.elo ||
      b.peakElo - a.peakElo ||
      b.matchesWon - a.matchesWon ||
      b.matchesPlayed - a.matchesPlayed ||
      a.eloReachedAt.localeCompare(b.eloReachedAt),
  )

  const n = sorted.length
  const base = Math.floor(n / 5)
  const remainder = n % 5
  const sizes: Record<Tier, number> = { 1: base, 2: base, 3: base, 4: base, 5: base }
  for (let i = 0; i < remainder; i++) sizes[EXTRA_TIER_PRIORITY[i]] += 1

  const results: TierResult[] = []
  let idx = 0
  for (const tier of [1, 2, 3, 4, 5] as const) {
    for (let i = 0; i < sizes[tier]; i++) {
      results.push({ userId: sorted[idx].userId, tier })
      idx++
    }
  }
  for (const p of calibrating) results.push({ userId: p.userId, tier: null })

  return results
}
