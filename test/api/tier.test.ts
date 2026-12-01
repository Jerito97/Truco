import { describe, expect, it } from 'vitest'
import { computeTiers, type TierPlayerInput } from '../../api/_lib/tier.js'

// Jugador de relleno: Elo distinto por índice (para que el orden sea
// inequívoco salvo que un test lo pise a propósito con overrides), siempre
// con los partidos suficientes para no calibrar.
function player(i: number, overrides: Partial<TierPlayerInput> = {}): TierPlayerInput {
  return {
    userId: `p${i}`,
    elo: 1000 - i, // p0 > p1 > p2... en Elo, así el orden "natural" es por índice
    peakElo: 1000 - i,
    matchesWon: 10,
    matchesPlayed: 20,
    eloReachedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function tierOf(results: ReturnType<typeof computeTiers>, userId: string) {
  return results.find((r) => r.userId === userId)?.tier
}

function tierSizes(results: ReturnType<typeof computeTiers>): Record<string, number> {
  const sizes: Record<string, number> = {}
  for (const r of results) {
    const key = r.tier === null ? 'calibrando' : String(r.tier)
    sizes[key] = (sizes[key] ?? 0) + 1
  }
  return sizes
}

describe('computeTiers — tamaño de los tiers', () => {
  it('10 jugadores: 2 en cada tier', () => {
    const players = Array.from({ length: 10 }, (_, i) => player(i))
    expect(tierSizes(computeTiers(players))).toEqual({ '1': 2, '2': 2, '3': 2, '4': 2, '5': 2 })
  })

  it('11 jugadores: el sobrante va al Tier 3', () => {
    const players = Array.from({ length: 11 }, (_, i) => player(i))
    expect(tierSizes(computeTiers(players))).toEqual({ '1': 2, '2': 2, '3': 3, '4': 2, '5': 2 })
  })

  it('12 jugadores: los sobrantes van a los Tiers 3 y 2', () => {
    const players = Array.from({ length: 12 }, (_, i) => player(i))
    expect(tierSizes(computeTiers(players))).toEqual({ '1': 2, '2': 3, '3': 3, '4': 2, '5': 2 })
  })

  it('13 jugadores: los sobrantes van a los Tiers 3, 2 y 4', () => {
    const players = Array.from({ length: 13 }, (_, i) => player(i))
    expect(tierSizes(computeTiers(players))).toEqual({ '1': 2, '2': 3, '3': 3, '4': 3, '5': 2 })
  })

  it('14 jugadores: los sobrantes van a los Tiers 3, 2, 4 y 1', () => {
    const players = Array.from({ length: 14 }, (_, i) => player(i))
    expect(tierSizes(computeTiers(players))).toEqual({ '1': 3, '2': 3, '3': 3, '4': 3, '5': 2 })
  })

  it('3 jugadores: se ocupan los Tiers 2, 3 y 4, nada más', () => {
    const players = Array.from({ length: 3 }, (_, i) => player(i))
    const results = computeTiers(players)
    expect(tierSizes(results)).toEqual({ '2': 1, '3': 1, '4': 1 })
    // El mejor de los 3 (p0, el de más Elo) va al Tier 2, no al 1.
    expect(tierOf(results, 'p0')).toBe(2)
    expect(tierOf(results, 'p1')).toBe(3)
    expect(tierOf(results, 'p2')).toBe(4)
  })
})

describe('computeTiers — orden de mejor a peor dentro de cada tier', () => {
  it('a más Elo, mejor tier (10 jugadores en orden de Elo)', () => {
    const players = Array.from({ length: 10 }, (_, i) => player(i))
    const results = computeTiers(players)
    // p0 y p1 (más Elo) → Tier 1; p8 y p9 (menos Elo) → Tier 5.
    expect(tierOf(results, 'p0')).toBe(1)
    expect(tierOf(results, 'p1')).toBe(1)
    expect(tierOf(results, 'p8')).toBe(5)
    expect(tierOf(results, 'p9')).toBe(5)
  })
})

describe('computeTiers — calibración', () => {
  it('con menos de 5 partidos jugados, queda "En calibración" (tier null)', () => {
    const players = [player(0, { matchesPlayed: 4 }), player(1), player(2), player(3), player(4), player(5)]
    const results = computeTiers(players)
    expect(tierOf(results, 'p0')).toBeNull()
  })

  it('un jugador en calibración no ocupa lugar ni afecta el tamaño de los tiers de los demás', () => {
    // 10 jugadores con partidos de sobra + 1 más con solo 4 partidos: el
    // reparto de los otros 10 tiene que ser el mismo que sin este jugador.
    const players = [...Array.from({ length: 10 }, (_, i) => player(i)), player(10, { matchesPlayed: 4 })]
    const results = computeTiers(players)
    const sizes = tierSizes(results)
    expect(sizes['calibrando']).toBe(1)
    expect(sizes['1']).toBe(2)
    expect(sizes['2']).toBe(2)
    expect(sizes['3']).toBe(2)
    expect(sizes['4']).toBe(2)
    expect(sizes['5']).toBe(2)
  })

  it('con exactamente 5 partidos jugados, ya no está en calibración', () => {
    const players = [player(0, { matchesPlayed: 5 }), player(1), player(2), player(3), player(4)]
    expect(tierOf(computeTiers(players), 'p0')).not.toBeNull()
  })
})

describe('computeTiers — criterios de desempate, en orden', () => {
  it('1° criterio: mayor Elo actual', () => {
    const players = [
      player(0, { userId: 'bajo', elo: 1000 }),
      player(1, { userId: 'alto', elo: 1100 }),
      ...Array.from({ length: 3 }, (_, i) => player(i + 2)),
    ]
    const results = computeTiers(players)
    expect(tierOf(results, 'alto')).toBeLessThan(tierOf(results, 'bajo') as number)
  })

  it('2° criterio (a igual Elo): mayor pico de Elo', () => {
    const players = [
      player(0, { userId: 'pico-bajo', elo: 1000, peakElo: 1000 }),
      player(1, { userId: 'pico-alto', elo: 1000, peakElo: 1200 }),
      ...Array.from({ length: 3 }, (_, i) => player(i + 2)),
    ]
    const results = computeTiers(players)
    expect(tierOf(results, 'pico-alto')).toBeLessThan(tierOf(results, 'pico-bajo') as number)
  })

  it('3° criterio (a igual Elo y pico): más partidos ganados', () => {
    const players = [
      player(0, { userId: 'menos-ganados', elo: 1000, peakElo: 1000, matchesWon: 5 }),
      player(1, { userId: 'mas-ganados', elo: 1000, peakElo: 1000, matchesWon: 15 }),
      ...Array.from({ length: 3 }, (_, i) => player(i + 2)),
    ]
    const results = computeTiers(players)
    expect(tierOf(results, 'mas-ganados')).toBeLessThan(tierOf(results, 'menos-ganados') as number)
  })

  it('4° criterio (a igual Elo, pico y ganados): más partidos jugados', () => {
    const players = [
      player(0, { userId: 'menos-jugados', elo: 1000, peakElo: 1000, matchesWon: 10, matchesPlayed: 15 }),
      player(1, { userId: 'mas-jugados', elo: 1000, peakElo: 1000, matchesWon: 10, matchesPlayed: 25 }),
      ...Array.from({ length: 3 }, (_, i) => player(i + 2)),
    ]
    const results = computeTiers(players)
    expect(tierOf(results, 'mas-jugados')).toBeLessThan(tierOf(results, 'menos-jugados') as number)
  })

  it('5° criterio (a igual todo lo anterior): quien llegó primero a su Elo actual', () => {
    const players = [
      player(0, {
        userId: 'llego-despues',
        elo: 1000,
        peakElo: 1000,
        matchesWon: 10,
        matchesPlayed: 20,
        eloReachedAt: '2026-06-01T00:00:00.000Z',
      }),
      player(1, {
        userId: 'llego-primero',
        elo: 1000,
        peakElo: 1000,
        matchesWon: 10,
        matchesPlayed: 20,
        eloReachedAt: '2026-01-01T00:00:00.000Z',
      }),
      ...Array.from({ length: 3 }, (_, i) => player(i + 2)),
    ]
    const results = computeTiers(players)
    expect(tierOf(results, 'llego-primero')).toBeLessThan(tierOf(results, 'llego-despues') as number)
  })
})
