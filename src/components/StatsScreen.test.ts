import { describe, expect, it } from 'vitest'
import { computePairStats, sortPairStats } from './StatsScreen'
import type { PairStat } from './StatsScreen'
import type { FinishedMatch } from '../types'

const stats: PairStat[] = [
  { name: 'Ana', played: 10, won: 5 }, // 50%
  { name: 'Bruno', played: 3, won: 3 }, // 100%, pero jugó poco
  { name: 'Cami', played: 6, won: 4 }, // 66%
]

const U = 'user-1'

function match(overrides: Partial<FinishedMatch>): FinishedMatch {
  return {
    id: 'm',
    played_at: '2026-01-01T00:00:00.000Z',
    team_a_name: 'A',
    team_b_name: 'B',
    team_a_player_ids: [U],
    team_b_player_ids: ['rival-1'],
    team_a_player_names: ['Yo'],
    team_b_player_names: ['Rival'],
    score_a: 30,
    score_b: 10,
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

describe('computePairStats', () => {
  it('agrupa rivales por id, no por nombre (sobrevive a un renombre)', () => {
    const matches = [
      match({ team_b_player_ids: ['r1'], team_b_player_names: ['Nombre Nuevo'], winner: 'A' }),
      match({ team_b_player_ids: ['r1'], team_b_player_names: ['Nombre Viejo'], winner: 'B' }),
    ]
    const stats = computePairStats(matches, U, 'opponent')
    // El primero en la lista es el más reciente (useMatches trae desc): su
    // nombre es el que debería quedar, no el viejo de la segunda vuelta.
    expect(stats).toEqual([{ name: 'Nombre Nuevo', played: 2, won: 1 }])
  })

  it('compañeros de equipo (relation: teammate) cuentan del mismo lado que el usuario', () => {
    const matches = [
      match({
        team_a_player_ids: [U, 'mate-1'],
        team_a_player_names: ['Yo', 'Compañero'],
        winner: 'A',
      }),
    ]
    expect(computePairStats(matches, U, 'teammate')).toEqual([{ name: 'Compañero', played: 1, won: 1 }])
    expect(computePairStats(matches, U, 'opponent')).toEqual([{ name: 'Rival', played: 1, won: 1 }])
  })
})

describe('sortPairStats', () => {
  it('"jugados": por cantidad de partidos, de más a menos', () => {
    expect(sortPairStats(stats, 'jugados').map((s) => s.name)).toEqual(['Ana', 'Cami', 'Bruno'])
  })

  it('"victorias": por cantidad de victorias, de más a menos', () => {
    expect(sortPairStats(stats, 'victorias').map((s) => s.name)).toEqual(['Ana', 'Cami', 'Bruno'])
  })

  it('"rendimiento": por porcentaje de victorias, no por cantidad jugada', () => {
    expect(sortPairStats(stats, 'rendimiento').map((s) => s.name)).toEqual(['Bruno', 'Cami', 'Ana'])
  })

  it('no muta el array original', () => {
    const copy = [...stats]
    sortPairStats(stats, 'rendimiento')
    expect(stats).toEqual(copy)
  })

  it('empate: desempata por más partidos jugados y después por nombre', () => {
    const tied: PairStat[] = [
      { name: 'Zulema', played: 4, won: 2 },
      { name: 'Ana', played: 4, won: 2 },
      { name: 'Bruno', played: 6, won: 3 },
    ]
    // Los tres tienen 50%: gana el que jugó más (Bruno), y entre Zulema/Ana
    // (mismos partidos) desempata el nombre.
    expect(sortPairStats(tied, 'rendimiento').map((s) => s.name)).toEqual(['Bruno', 'Ana', 'Zulema'])
  })
})
