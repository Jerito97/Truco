import { describe, expect, it } from 'vitest'
import {
  computePicaPicaMatchRecord,
  computePicaPicaMatchRecordFromDuels,
  computePicaPicaPointDiff,
  computePicaPicaRivalMatchStats,
  computePicaPicaRivalStats,
  computeRivalStats,
  filterPicaPicaDuelsAgainst,
  headToHeadRecord,
  listPicaPicaDuels,
  type PicaPicaDuelEntry,
} from './PlayerStats'
import type { FinishedMatch } from '../types'

function duel(overrides: Partial<PicaPicaDuelEntry>): PicaPicaDuelEntry {
  return { matchId: 'm', playedAt: '2026-01-01T00:00:00.000Z', rivalName: 'Rival', myScore: 1, rivalScore: 0, ...overrides }
}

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

describe('computeRivalStats', () => {
  it('sin partidos, no hay rival destacado', () => {
    expect(computeRivalStats([], U)).toEqual({ best: null, worst: null })
  })

  it('identifica al rival más ganado y al más perdido', () => {
    const matches = [
      match({ team_b_player_ids: ['r1'], team_b_player_names: ['Mulo'], winner: 'A' }),
      match({ team_b_player_ids: ['r1'], team_b_player_names: ['Mulo'], winner: 'A' }),
      match({ team_a_player_ids: ['r2'], team_a_player_names: ['Patroclo'], team_b_player_ids: [U], team_b_player_names: ['Yo'], winner: 'A' }),
    ]
    const { best, worst } = computeRivalStats(matches, U)
    expect(best).toEqual({ name: 'Mulo', wins: 2 })
    expect(worst).toEqual({ name: 'Patroclo', losses: 1 })
  })

  it('identifica al rival por id, no por nombre (sobrevive a un renombre)', () => {
    const matches = [
      match({ team_b_player_ids: ['r1'], team_b_player_names: ['Nombre Nuevo'], winner: 'A' }),
      match({ team_b_player_ids: ['r1'], team_b_player_names: ['Nombre Viejo'], winner: 'A' }),
    ]
    const { best } = computeRivalStats(matches, U)
    // El primero en la lista es el más reciente (useMatches trae desc): su
    // nombre es el que debería quedar.
    expect(best).toEqual({ name: 'Nombre Nuevo', wins: 2 })
  })

  it('en un equipo de varios, cuenta a cada rival del otro equipo', () => {
    const matches = [
      match({
        team_a_player_ids: [U, 'mate'],
        team_a_player_names: ['Yo', 'Compañero'],
        team_b_player_ids: ['r1', 'r2'],
        team_b_player_names: ['Rival1', 'Rival2'],
        winner: 'A',
      }),
    ]
    const { best } = computeRivalStats(matches, U)
    expect(best?.wins).toBe(1)
    // Cualquiera de los dos rivales del otro equipo es un candidato válido a
    // "más ganado" con 1 victoria cada uno; alcanza con que no cuente a mate.
    expect(['Rival1', 'Rival2']).toContain(best?.name)
  })
})

describe('headToHeadRecord', () => {
  it('sin partidos, 0 a 0', () => {
    expect(headToHeadRecord([], U)).toEqual({ wins: 0, losses: 0 })
  })

  it('cuenta victorias y derrotas de playerId sin importar de qué lado jugó', () => {
    const matches = [
      match({ winner: 'A' }), // U en A, gana
      match({ team_a_player_ids: ['rival-1'], team_a_player_names: ['Rival'], team_b_player_ids: [U], team_b_player_names: ['Yo'], winner: 'A' }), // U en B, pierde
      match({ winner: 'B' }), // U en A, pierde
    ]
    expect(headToHeadRecord(matches, U)).toEqual({ wins: 1, losses: 2 })
  })
})

describe('computePicaPicaMatchRecord', () => {
  it('sin pica-pica jugado, todo en 0', () => {
    expect(computePicaPicaMatchRecord([match({})], U)).toEqual({ played: 0, won: 0, drawn: 0, lost: 0 })
  })

  it('un duelo real cuenta el partido como ganado/perdido/empatado', () => {
    const won = match({
      pica_pica_rounds: [{ duels: [{ aId: U, bId: 'rival-1', aName: 'Yo', bName: 'Rival', scoreA: 2, scoreB: 1 }] }],
    })
    const lost = match({
      pica_pica_rounds: [{ duels: [{ aId: U, bId: 'rival-1', aName: 'Yo', bName: 'Rival', scoreA: 0, scoreB: 2 }] }],
    })
    const drawn = match({
      pica_pica_rounds: [{ duels: [{ aId: U, bId: 'rival-1', aName: 'Yo', bName: 'Rival', scoreA: 1, scoreB: 1 }] }],
    })
    expect(computePicaPicaMatchRecord([won, lost, drawn], U)).toEqual({ played: 3, won: 1, drawn: 1, lost: 1 })
  })

  it('si en un mismo partido se jugó pica-pica más de una vez, suma los duelos de ESE partido y el neto decide', () => {
    const m = match({
      pica_pica_rounds: [
        { duels: [{ aId: U, bId: 'rival-1', aName: 'Yo', bName: 'Rival', scoreA: 3, scoreB: 0 }] }, // ganó esta ronda
        { duels: [{ aId: U, bId: 'rival-1', aName: 'Yo', bName: 'Rival', scoreA: 0, scoreB: 1 }] }, // perdió esta otra
      ],
    })
    // neto: 3 a 1 a favor → el partido cuenta como ganado, no como dos partidos
    expect(computePicaPicaMatchRecord([m], U)).toEqual({ played: 1, won: 1, drawn: 0, lost: 0 })
  })

  it('un duelo en 0 a 0 no cuenta el partido como jugado', () => {
    const m = match({
      pica_pica_rounds: [{ duels: [{ aId: U, bId: 'rival-1', aName: 'Yo', bName: 'Rival', scoreA: 0, scoreB: 0 }] }],
    })
    expect(computePicaPicaMatchRecord([m], U)).toEqual({ played: 0, won: 0, drawn: 0, lost: 0 })
  })
})

describe('computePicaPicaPointDiff', () => {
  it('sin duelos, 0', () => {
    expect(computePicaPicaPointDiff([])).toBe(0)
  })

  it('suma (mis puntos - los del rival) de cada duelo', () => {
    const duels = [duel({ myScore: 5, rivalScore: 2 }), duel({ myScore: 1, rivalScore: 4 }), duel({ myScore: 3, rivalScore: 3 })]
    // (5-2) + (1-4) + (3-3) = 3 - 3 + 0 = 0
    expect(computePicaPicaPointDiff(duels)).toBe(0)
  })

  it('puede dar negativo', () => {
    expect(computePicaPicaPointDiff([duel({ myScore: 0, rivalScore: 5 })])).toBe(-5)
  })
})

describe('computePicaPicaRivalStats', () => {
  it('sin duelos, lista vacía', () => {
    expect(computePicaPicaRivalStats([])).toEqual([])
  })

  it('agrupa los duelos por rival, con récord y diferencial de puntos', () => {
    const duels = [
      duel({ rivalName: 'Mulo', myScore: 5, rivalScore: 2 }),
      duel({ rivalName: 'Mulo', myScore: 1, rivalScore: 4 }),
      duel({ rivalName: 'Patroclo', myScore: 3, rivalScore: 3 }),
    ]
    const stats = computePicaPicaRivalStats(duels)
    expect(stats).toContainEqual({ rivalId: undefined, name: 'Mulo', played: 2, won: 1, drawn: 0, lost: 1, pointDiff: 0 })
    expect(stats).toContainEqual({ rivalId: undefined, name: 'Patroclo', played: 1, won: 0, drawn: 1, lost: 0, pointDiff: 0 })
  })

  it('agrupa por rivalId, no por nombre (sobrevive a un renombre)', () => {
    const duels = [
      duel({ rivalId: 'r1', rivalName: 'Nombre Nuevo', myScore: 5, rivalScore: 2 }),
      duel({ rivalId: 'r1', rivalName: 'Nombre Viejo', myScore: 1, rivalScore: 4 }),
    ]
    const stats = computePicaPicaRivalStats(duels)
    // El primero en la lista es el más reciente, así que su nombre es el que queda.
    expect(stats).toEqual([{ rivalId: 'r1', name: 'Nombre Nuevo', played: 2, won: 1, drawn: 0, lost: 1, pointDiff: 0 }])
  })
})

describe('computePicaPicaRivalMatchStats', () => {
  it('sin duelos, lista vacía', () => {
    expect(computePicaPicaRivalMatchStats([])).toEqual([])
  })

  it('varios duelos contra el mismo rival en el mismo partido cuentan como UN solo resultado', () => {
    const duels = [
      duel({ matchId: 'm1', rivalId: 'r1', rivalName: 'Patroclo', myScore: 3, rivalScore: 0 }),
      duel({ matchId: 'm1', rivalId: 'r1', rivalName: 'Patroclo', myScore: 0, rivalScore: 1 }),
      duel({ matchId: 'm2', rivalId: 'r1', rivalName: 'Patroclo', myScore: 2, rivalScore: 2 }),
    ]
    // m1: neto 3 a 1 a favor (gana ESE partido); m2: empate → 2 partidos, no 3 duelos
    // diferencial: (3-0) + (0-1) + (2-2) = 3 - 1 + 0 = 2
    expect(computePicaPicaRivalMatchStats(duels)).toEqual([
      { rivalId: 'r1', name: 'Patroclo', played: 2, won: 1, drawn: 1, lost: 0, pointDiff: 2 },
    ])
  })

  it('el diferencial de puntos es el mismo que agrupando por duelo', () => {
    const duels = [
      duel({ matchId: 'm1', rivalId: 'r1', rivalName: 'Mulo', myScore: 5, rivalScore: 2 }),
      duel({ matchId: 'm1', rivalId: 'r1', rivalName: 'Mulo', myScore: 1, rivalScore: 4 }),
    ]
    expect(computePicaPicaRivalMatchStats(duels)[0].pointDiff).toBe(computePicaPicaRivalStats(duels)[0].pointDiff)
  })

  it('agrupa por rivalId, no por nombre (sobrevive a un renombre)', () => {
    const duels = [
      duel({ matchId: 'm1', rivalId: 'r1', rivalName: 'Nombre Nuevo', myScore: 5, rivalScore: 2 }),
      duel({ matchId: 'm2', rivalId: 'r1', rivalName: 'Nombre Viejo', myScore: 1, rivalScore: 4 }),
    ]
    const stats = computePicaPicaRivalMatchStats(duels)
    expect(stats).toEqual([{ rivalId: 'r1', name: 'Nombre Nuevo', played: 2, won: 1, drawn: 0, lost: 1, pointDiff: 0 }])
  })
})

describe('computePicaPicaMatchRecordFromDuels', () => {
  it('sin duelos, todo en 0', () => {
    expect(computePicaPicaMatchRecordFromDuels([])).toEqual({ played: 0, won: 0, drawn: 0, lost: 0 })
  })

  it('un duelo por partido: cada uno cuenta como un partido', () => {
    const duels = [
      duel({ matchId: 'm1', myScore: 3, rivalScore: 1 }),
      duel({ matchId: 'm2', myScore: 0, rivalScore: 2 }),
      duel({ matchId: 'm3', myScore: 2, rivalScore: 2 }),
    ]
    expect(computePicaPicaMatchRecordFromDuels(duels)).toEqual({ played: 3, won: 1, drawn: 1, lost: 1 })
  })

  it('varios duelos en el mismo partido (varias rondas) cuentan como UN solo partido, por el neto', () => {
    const duels = [
      duel({ matchId: 'm1', myScore: 3, rivalScore: 0 }), // ganó esta ronda
      duel({ matchId: 'm1', myScore: 0, rivalScore: 1 }), // perdió esta otra
      duel({ matchId: 'm2', myScore: 1, rivalScore: 1 }),
    ]
    // m1: neto 3 a 1 a favor → un solo partido ganado, no dos duelos sueltos
    expect(computePicaPicaMatchRecordFromDuels(duels)).toEqual({ played: 2, won: 1, drawn: 1, lost: 0 })
  })
})

describe('filterPicaPicaDuelsAgainst', () => {
  it('se queda solo con los duelos contra ese rival puntual', () => {
    const duels = [
      duel({ rivalId: 'r1', rivalName: 'Mulo' }),
      duel({ rivalId: 'r2', rivalName: 'Patroclo' }),
    ]
    expect(filterPicaPicaDuelsAgainst(duels, 'r1', 'Mulo')).toEqual([duels[0]])
  })

  it('sin rivalId (partido muy viejo), cae al nombre', () => {
    const duels = [duel({ rivalId: undefined, rivalName: 'Mulo' })]
    expect(filterPicaPicaDuelsAgainst(duels, 'r1', 'Mulo')).toEqual(duels)
  })
})

describe('listPicaPicaDuels', () => {
  it('sin pica-pica jugado, lista vacía', () => {
    expect(listPicaPicaDuels([match({})], U)).toEqual([])
  })

  it('arma una entrada por duelo real, con el rival y el resultado', () => {
    const matches = [
      match({
        id: 'm1',
        played_at: '2026-02-01T00:00:00.000Z',
        pica_pica_rounds: [{ duels: [{ aId: U, bId: 'rival-1', aName: 'Yo', bName: 'Rival', scoreA: 2, scoreB: 1 }] }],
      }),
    ]
    expect(listPicaPicaDuels(matches, U)).toEqual([
      { matchId: 'm1', playedAt: '2026-02-01T00:00:00.000Z', rivalId: 'rival-1', rivalName: 'Rival', myScore: 2, rivalScore: 1 },
    ])
  })

  it('si el duelo no guarda el id del rival (partido viejo), lo resuelve buscando el nombre en la lista de jugadores de ese mismo partido', () => {
    const matches = [
      match({
        id: 'm1',
        team_b_player_ids: ['rival-1'],
        team_b_player_names: ['Rival'],
        pica_pica_rounds: [{ duels: [{ aName: 'Yo', bName: 'Rival', scoreA: 2, scoreB: 1 }] }],
      }),
    ]
    expect(listPicaPicaDuels(matches, U)[0].rivalId).toBe('rival-1')
  })

  it('un mismo partido jugado dos veces aparece como dos entradas separadas', () => {
    const m = match({
      id: 'm1',
      pica_pica_rounds: [
        { duels: [{ aId: U, bId: 'rival-1', aName: 'Yo', bName: 'Rival', scoreA: 3, scoreB: 0 }] },
        { duels: [{ aId: U, bId: 'rival-1', aName: 'Yo', bName: 'Rival', scoreA: 0, scoreB: 1 }] },
      ],
    })
    expect(listPicaPicaDuels([m], U)).toHaveLength(2)
  })

  it('un duelo en 0 a 0 no aparece en la lista', () => {
    const matches = [
      match({
        pica_pica_rounds: [{ duels: [{ aId: U, bId: 'rival-1', aName: 'Yo', bName: 'Rival', scoreA: 0, scoreB: 0 }] }],
      }),
    ]
    expect(listPicaPicaDuels(matches, U)).toEqual([])
  })

  it('ignora duelos de otros jugadores del mismo partido', () => {
    const matches = [
      match({
        team_a_player_ids: [U, 'mate'],
        team_a_player_names: ['Yo', 'Compañero'],
        pica_pica_rounds: [
          { duels: [{ aId: 'mate', bId: 'rival-1', aName: 'Compañero', bName: 'Rival', scoreA: 3, scoreB: 0 }] },
        ],
      }),
    ]
    expect(listPicaPicaDuels(matches, U)).toEqual([])
  })
})
