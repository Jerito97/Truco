import { describe, expect, it } from 'vitest'
import {
  INITIAL_ELO,
  RULESET_2027,
  RULESET_CUTOFF_YEAR,
  computeMatchDeltas,
  expectedScore,
  individualMultiplier,
  recomputeEloHistory,
  roundElo,
  rulesetForYear,
  teamKFor,
  validateMatchInput,
  type EloMatchInput,
  type PlayerState,
} from '../../api/_lib/elo.js'

describe('expectedScore', () => {
  it('con el mismo rating, espera 0.5', () => {
    expect(expectedScore(1000, 1000)).toBeCloseTo(0.5)
  })

  it('favorece a quien tiene más rating', () => {
    expect(expectedScore(1200, 1000)).toBeGreaterThan(0.5)
    expect(expectedScore(1000, 1200)).toBeLessThan(0.5)
  })
})

describe('teamKFor', () => {
  it('32 en 2v2, 24 en 3v3, 40 en 1v1', () => {
    expect(teamKFor(2)).toBe(32)
    expect(teamKFor(3)).toBe(24)
    expect(teamKFor(1)).toBe(40)
  })
})

describe('individualMultiplier', () => {
  it('×1,5 durante los primeros 5 partidos, ×1 de ahí en más', () => {
    expect(individualMultiplier(0)).toBe(1.5)
    expect(individualMultiplier(4)).toBe(1.5)
    expect(individualMultiplier(5)).toBe(1)
    expect(individualMultiplier(30)).toBe(1)
  })
})

describe('roundElo', () => {
  it('redondea al entero más cercano', () => {
    expect(roundElo(1012.33)).toBe(1012)
    expect(roundElo(1012.67)).toBe(1013)
  })
})

describe('validateMatchInput', () => {
  const base = {
    teamAPlayerIds: ['a'],
    teamBPlayerIds: ['b'],
    scoreA: 15,
    scoreB: 5,
    winner: 'A' as const,
    picaPicaRounds: [],
  }

  it('acepta un partido 1v1, 2v2 o 3v3 válido', () => {
    expect(validateMatchInput(base)).toBeNull()
    expect(validateMatchInput({ ...base, teamAPlayerIds: ['a', 'c'], teamBPlayerIds: ['b', 'd'] })).toBeNull()
  })

  it('rechaza equipos de tamaño distinto a 1, 2 o 3', () => {
    expect(validateMatchInput({ ...base, teamAPlayerIds: ['a', 'c', 'e', 'f'], teamBPlayerIds: ['b', 'd', 'g', 'h'] })).toMatch(
      /1, 2 o 3/,
    )
  })

  it('rechaza equipos de tamaños distintos entre sí', () => {
    expect(validateMatchInput({ ...base, teamAPlayerIds: ['a', 'c'], teamBPlayerIds: ['b'] })).toMatch(/mismo tamaño/)
  })

  it('rechaza jugadores repetidos (en el mismo equipo o en equipos distintos)', () => {
    expect(validateMatchInput({ ...base, teamAPlayerIds: ['a'], teamBPlayerIds: ['a'] })).toMatch(/repetido/)
  })

  it('rechaza puntaje negativo', () => {
    expect(validateMatchInput({ ...base, scoreA: -1 })).toMatch(/negativo/)
  })

  it('rechaza pica-pica en un partido que no es 3v3', () => {
    const conPica = {
      ...base,
      picaPicaRounds: [{ duels: [{ aId: 'a', bId: 'b', aName: 'A', bName: 'B', scoreA: 5, scoreB: 2 }] }],
    }
    expect(validateMatchInput(conPica)).toMatch(/3 contra 3/)
  })

  it('acepta pica-pica en un 3v3 bien armado', () => {
    const ok = {
      teamAPlayerIds: ['a1', 'a2', 'a3'],
      teamBPlayerIds: ['b1', 'b2', 'b3'],
      scoreA: 15,
      scoreB: 10,
      winner: 'A' as const,
      picaPicaRounds: [
        {
          duels: [
            { aId: 'a1', bId: 'b1', aName: 'A1', bName: 'B1', scoreA: 3, scoreB: 1 },
            { aId: 'a2', bId: 'b2', aName: 'A2', bName: 'B2', scoreA: 1, scoreB: 2 },
            { aId: 'a3', bId: 'b3', aName: 'A3', bName: 'B3', scoreA: 2, scoreB: 2 },
          ],
        },
      ],
    }
    expect(validateMatchInput(ok)).toBeNull()
  })

  it('rechaza un duelo que no enfrenta a un jugador de cada equipo', () => {
    const malo = {
      teamAPlayerIds: ['a1', 'a2', 'a3'],
      teamBPlayerIds: ['b1', 'b2', 'b3'],
      scoreA: 15,
      scoreB: 10,
      winner: 'A' as const,
      picaPicaRounds: [
        {
          // El primer duelo enfrenta a dos jugadores del mismo equipo (a1 y
          // a2), en vez de uno de cada lado.
          duels: [
            { aId: 'a1', bId: 'a2', aName: 'A1', bName: 'A2', scoreA: 3, scoreB: 1 },
            { aId: 'a2', bId: 'b2', aName: 'A2', bName: 'B2', scoreA: 1, scoreB: 2 },
            { aId: 'a3', bId: 'b3', aName: 'A3', bName: 'B3', scoreA: 2, scoreB: 2 },
          ],
        },
      ],
    }
    expect(validateMatchInput(malo)).toMatch(/un jugador de cada equipo/)
  })

  it('rechaza que las parejas de pica-pica cambien de una ronda a otra', () => {
    const malo = {
      teamAPlayerIds: ['a1', 'a2', 'a3'],
      teamBPlayerIds: ['b1', 'b2', 'b3'],
      scoreA: 15,
      scoreB: 10,
      winner: 'A' as const,
      picaPicaRounds: [
        {
          duels: [
            { aId: 'a1', bId: 'b1', aName: 'A1', bName: 'B1', scoreA: 3, scoreB: 1 },
            { aId: 'a2', bId: 'b2', aName: 'A2', bName: 'B2', scoreA: 1, scoreB: 2 },
            { aId: 'a3', bId: 'b3', aName: 'A3', bName: 'B3', scoreA: 2, scoreB: 2 },
          ],
        },
        {
          // a1 ahora enfrenta a b2 en vez de a b1: cambió la pareja.
          duels: [
            { aId: 'a1', bId: 'b2', aName: 'A1', bName: 'B2', scoreA: 1, scoreB: 1 },
            { aId: 'a2', bId: 'b1', aName: 'A2', bName: 'B1', scoreA: 1, scoreB: 1 },
            { aId: 'a3', bId: 'b3', aName: 'A3', bName: 'B3', scoreA: 1, scoreB: 1 },
          ],
        },
      ],
    }
    expect(validateMatchInput(malo)).toMatch(/no pueden cambiar/)
  })
})

function match(input: Partial<EloMatchInput> & { id: string }): EloMatchInput {
  return {
    teamAPlayerIds: ['a'],
    teamBPlayerIds: ['b'],
    winner: 'A',
    picaPicaRounds: [],
    ...input,
  }
}

function state(entries: Record<string, PlayerState>): Map<string, PlayerState> {
  return new Map(Object.entries(entries))
}

// El documento pide tolerancia ±0,01 para sus ejemplos (sus propias tablas
// están redondeadas a 2 decimales antes de sumarlas, así que encadenar nueva
// de a un cálculo sin redondear puede diferir en el último centésimo).
function expectCloseTo(actual: number, expected: number, tolerance = 0.01) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance)
}

// Los 3 ejemplos de la sección 5 del documento de Elo (tolerancia ±0,01,
// como pide el propio documento), probados directo contra computeMatchDeltas
// con el "antes" exacto de cada tabla.
describe('computeMatchDeltas — ejemplos del documento', () => {
  it('ejemplo 1: 3v3 con pica-pica y un jugador nuevo', () => {
    const before = state({
      juan: { rating: 1100, gamesPlayed: 20 },
      pedro: { rating: 1000, gamesPlayed: 3 }, // nuevo: ×1,5
      ana: { rating: 1050, gamesPlayed: 12 },
      lucas: { rating: 1000, gamesPlayed: 15 },
      martin: { rating: 950, gamesPlayed: 8 },
      sofi: { rating: 975, gamesPlayed: 30 },
    })
    const m: EloMatchInput = {
      id: 'm1',
      teamAPlayerIds: ['juan', 'pedro', 'ana'],
      teamBPlayerIds: ['lucas', 'martin', 'sofi'],
      winner: 'A',
      picaPicaRounds: [
        {
          duels: [
            { aId: 'juan', bId: 'lucas', aName: 'Juan', bName: 'Lucas', scoreA: 5, scoreB: 2 },
            { aId: 'pedro', bId: 'martin', aName: 'Pedro', bName: 'Martín', scoreA: 1, scoreB: 4 },
            { aId: 'ana', bId: 'sofi', aName: 'Ana', bName: 'Sofi', scoreA: 3, scoreB: 3 },
          ],
        },
      ],
    }
    const rows = computeMatchDeltas(m, before)
    const by = (id: string) => rows.find((r) => r.userId === id)!

    expectCloseTo(by('juan').eloTeamDelta, 9.45)
    expectCloseTo(by('juan').eloPicaDelta, 2.88)
    expectCloseTo(by('juan').eloAfter, 1112.33)

    expectCloseTo(by('pedro').eloTeamDelta, 14.17)
    expectCloseTo(by('pedro').eloPicaDelta, -6.86)
    expectCloseTo(by('pedro').eloAfter, 1007.31)

    expectCloseTo(by('ana').eloTeamDelta, 9.45)
    expectCloseTo(by('ana').eloPicaDelta, -0.85)
    expectCloseTo(by('ana').eloAfter, 1058.6)

    expectCloseTo(by('lucas').eloTeamDelta, -9.45)
    expectCloseTo(by('lucas').eloPicaDelta, -2.88)
    expectCloseTo(by('lucas').eloAfter, 987.67)

    expectCloseTo(by('martin').eloTeamDelta, -9.45)
    expectCloseTo(by('martin').eloPicaDelta, 4.57)
    expectCloseTo(by('martin').eloAfter, 945.12)

    expectCloseTo(by('sofi').eloTeamDelta, -9.45)
    expectCloseTo(by('sofi').eloPicaDelta, 0.85)
    expectCloseTo(by('sofi').eloAfter, 966.4)
  })

  it('ejemplo 2: 2v2, gana el equipo con menos Elo', () => {
    const before = state({
      juan: { rating: 1100, gamesPlayed: 20 },
      pedro: { rating: 1000, gamesPlayed: 10 },
      lucas: { rating: 1000, gamesPlayed: 15 },
      martin: { rating: 950, gamesPlayed: 8 },
    })
    const m: EloMatchInput = {
      id: 'm1',
      teamAPlayerIds: ['juan', 'pedro'],
      teamBPlayerIds: ['lucas', 'martin'],
      winner: 'B',
      picaPicaRounds: [],
    }
    const rows = computeMatchDeltas(m, before)
    const by = (id: string) => rows.find((r) => r.userId === id)!

    expect(by('juan').eloAfter).toBeCloseTo(1080.6, 2)
    expect(by('pedro').eloAfter).toBeCloseTo(980.6, 2)
    expect(by('lucas').eloAfter).toBeCloseTo(1019.4, 2)
    expect(by('martin').eloAfter).toBeCloseTo(969.4, 2)
  })

  it('ejemplo 3: 2v2 entre jugadores nuevos con el mismo Elo', () => {
    const before = state({
      a1: { rating: 1000, gamesPlayed: 0 },
      a2: { rating: 1000, gamesPlayed: 0 },
      b1: { rating: 1000, gamesPlayed: 0 },
      b2: { rating: 1000, gamesPlayed: 0 },
    })
    const m: EloMatchInput = {
      id: 'm1',
      teamAPlayerIds: ['a1', 'a2'],
      teamBPlayerIds: ['b1', 'b2'],
      winner: 'A',
      picaPicaRounds: [],
    }
    const rows = computeMatchDeltas(m, before)
    for (const r of rows.filter((r) => r.userId.startsWith('a'))) expect(r.eloTeamDelta).toBe(24)
    for (const r of rows.filter((r) => r.userId.startsWith('b'))) expect(r.eloTeamDelta).toBe(-24)
  })

  it('1 vs 1 (agregado fuera del documento original): K=40', () => {
    const before = state({ a: { rating: 1000, gamesPlayed: 0 }, b: { rating: 1000, gamesPlayed: 0 } })
    const m: EloMatchInput = { id: 'm1', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'], winner: 'A', picaPicaRounds: [] }
    const rows = computeMatchDeltas(m, before)
    // E=0.5, K=40, mult=1.5 (0 partidos jugados): 40*1.5*0.5=30
    expect(rows.find((r) => r.userId === 'a')!.eloTeamDelta).toBe(30)
    expect(rows.find((r) => r.userId === 'b')!.eloTeamDelta).toBe(-30)
  })
})

describe('recomputeEloHistory', () => {
  it('arranca a todos en 1000 y encadena computeMatchDeltas partido a partido', () => {
    const { ratings } = recomputeEloHistory([match({ id: 'm1', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'] })])
    // 1v1, ambos nuevos: K=40, mult=1.5, E=0.5 => delta=±30
    expect(ratings.get('a')).toBe(1030)
    expect(ratings.get('b')).toBe(970)
  })

  it('el pica-pica se calcula una sola vez por partido, sumando todas las rondas contra el mismo rival', () => {
    const m = match({
      id: 'm1',
      teamAPlayerIds: ['a1', 'a2', 'a3'],
      teamBPlayerIds: ['b1', 'b2', 'b3'],
      picaPicaRounds: [
        {
          duels: [
            { aId: 'a1', bId: 'b1', aName: 'A', bName: 'B', scoreA: 3, scoreB: 5 },
            { aId: 'a2', bId: 'b2', aName: 'A2', bName: 'B2', scoreA: 0, scoreB: 0 },
            { aId: 'a3', bId: 'b3', aName: 'A3', bName: 'B3', scoreA: 0, scoreB: 0 },
          ],
        },
        {
          duels: [
            { aId: 'a1', bId: 'b1', aName: 'A', bName: 'B', scoreA: 4, scoreB: 1 },
            { aId: 'a2', bId: 'b2', aName: 'A2', bName: 'B2', scoreA: 0, scoreB: 0 },
            { aId: 'a3', bId: 'b3', aName: 'A3', bName: 'B3', scoreA: 0, scoreB: 0 },
          ],
        },
      ],
    })
    // Neto entre a1/b1: a1 7 - b1 6 => gana a1 el pica-pica a pesar de haber
    // perdido la primera ronda.
    const { rows } = recomputeEloHistory([m])
    const picaRowA1 = rows.find((r) => r.userId === 'a1')!
    const picaRowB1 = rows.find((r) => r.userId === 'b1')!
    expect(picaRowA1.eloPicaDelta).toBeGreaterThan(0)
    expect(picaRowB1.eloPicaDelta).toBeLessThan(0)
  })

  it('un pica-pica 0-0 (nunca cargado) no mueve el Elo', () => {
    const m = match({
      id: 'm1',
      teamAPlayerIds: ['a1', 'a2', 'a3'],
      teamBPlayerIds: ['b1', 'b2', 'b3'],
      picaPicaRounds: [
        {
          duels: [
            { aId: 'a1', bId: 'b1', aName: 'A', bName: 'B', scoreA: 0, scoreB: 0 },
            { aId: 'a2', bId: 'b2', aName: 'A2', bName: 'B2', scoreA: 0, scoreB: 0 },
            { aId: 'a3', bId: 'b3', aName: 'A3', bName: 'B3', scoreA: 0, scoreB: 0 },
          ],
        },
      ],
    })
    const { rows } = recomputeEloHistory([m])
    expect(rows.find((r) => r.userId === 'a1')!.eloPicaDelta).toBe(0)
  })

  it('un duelo sin id de alguno de los dos lados se salta (partido viejo sin id guardado)', () => {
    const m = match({
      id: 'm1',
      teamAPlayerIds: ['a1', 'a2', 'a3'],
      teamBPlayerIds: ['b1', 'b2', 'b3'],
      picaPicaRounds: [
        {
          duels: [
            { aName: 'A', bName: 'B', scoreA: 5, scoreB: 1 },
            { aId: 'a2', bId: 'b2', aName: 'A2', bName: 'B2', scoreA: 0, scoreB: 0 },
            { aId: 'a3', bId: 'b3', aName: 'A3', bName: 'B3', scoreA: 0, scoreB: 0 },
          ],
        },
      ],
    })
    const { rows } = recomputeEloHistory([m])
    expect(rows.find((r) => r.userId === 'a1')!.eloPicaDelta).toBe(0)
  })

  it('ignora el pica-pica si de alguna forma quedó guardado en un partido que no es 3v3', () => {
    const m = match({
      id: 'm1',
      teamAPlayerIds: ['a'],
      teamBPlayerIds: ['b'],
      picaPicaRounds: [{ duels: [{ aId: 'a', bId: 'b', aName: 'A', bName: 'B', scoreA: 10, scoreB: 0 }] }],
    })
    const { rows } = recomputeEloHistory([m])
    expect(rows.find((r) => r.userId === 'a')!.eloPicaDelta).toBe(0)
  })

  it('compone correctamente a través de varios partidos para el mismo jugador', () => {
    const matches = [
      match({ id: 'm1', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'], winner: 'A' }),
      match({ id: 'm2', teamAPlayerIds: ['a'], teamBPlayerIds: ['c'], winner: 'A' }),
    ]
    const { ratings, rows } = recomputeEloHistory(matches)
    const m2RowA = rows.find((r) => r.matchId === 'm2' && r.userId === 'a')!
    // El before del segundo partido de "a" debe ser su after del primero, no 1000 de nuevo
    expect(m2RowA.eloBefore).toBe(1030)
    expect(ratings.get('a')).toBe(m2RowA.eloAfter)
  })

  it('el multiplicador de jugador nuevo usa los partidos previos de CADA jugador, no un contador compartido', () => {
    // "a" ya jugó varios partidos generales (mult ×1), "b" es nuevo (mult ×1,5)
    const previos = Array.from({ length: 10 }, (_, i) =>
      match({ id: `prev-${i}`, teamAPlayerIds: ['a'], teamBPlayerIds: ['z'], winner: 'A' }),
    )
    const decisivo = match({ id: 'm-final', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'], winner: 'B' })
    const { rows } = recomputeEloHistory([...previos, decisivo])
    const rowA = rows.find((r) => r.matchId === 'm-final' && r.userId === 'a')!
    const rowB = rows.find((r) => r.matchId === 'm-final' && r.userId === 'b')!
    expect(Math.abs(rowA.eloTeamDelta)).toBeLessThan(Math.abs(rowB.eloTeamDelta))
  })

  it('promedia el rating del equipo cuando hay más de un jugador por lado', () => {
    const m = match({ id: 'm1', teamAPlayerIds: ['a1', 'a2'], teamBPlayerIds: ['b1', 'b2'], winner: 'A' })
    const { rows } = recomputeEloHistory([m])
    for (const r of rows) expect(r.eloBefore).toBe(INITIAL_ELO)
    // Todos arrancan iguales, E=0.5 para ambos equipos, 2v2 (K=32), todos
    // nuevos (mult ×1,5): delta = round(32*1,5*0,5) = 24.
    expect(rows.filter((r) => r.userId.startsWith('a')).every((r) => r.eloTeamDelta === 24)).toBe(true)
    expect(rows.filter((r) => r.userId.startsWith('b')).every((r) => r.eloTeamDelta === -24)).toBe(true)
  })
})

describe('rulesetForYear', () => {
  it('usa el ruleset actual hasta 2026 y el de 2027 de ahí en adelante', () => {
    expect(RULESET_CUTOFF_YEAR).toBe(2027)
    expect(rulesetForYear(2025)).not.toBe(RULESET_2027)
    expect(rulesetForYear(2026)).not.toBe(RULESET_2027)
    expect(rulesetForYear(2027)).toBe(RULESET_2027)
    expect(rulesetForYear(2030)).toBe(RULESET_2027)
  })
})

describe('computeMatchDeltas — ruleset 2027', () => {
  it('dobla el K de equipo (3v3) y amortigua el expected score', () => {
    const m = match({ id: 'm1', teamAPlayerIds: ['a1', 'a2', 'a3'], teamBPlayerIds: ['b1', 'b2', 'b3'], winner: 'A' })
    const { rows } = recomputeEloHistory([m], RULESET_2027)
    // Todos en 1000, E=0.5 ajustado a 0,25+0,5*0,5=0,5 (no cambia en el
    // empate exacto), K=48 (3v3), sin multiplicador de jugador nuevo en este
    // ruleset: 48*1*0,5 = 24.
    expect(rows.filter((r) => r.userId.startsWith('a')).every((r) => r.eloTeamDelta === 24)).toBe(true)
    expect(rows.filter((r) => r.userId.startsWith('b')).every((r) => r.eloTeamDelta === -24)).toBe(true)
  })

  it('amortigua un expected score lejos de 0,5 hacia el centro', () => {
    const before = state({ a: { rating: 1400, gamesPlayed: 30 }, b: { rating: 1000, gamesPlayed: 30 } })
    const m: EloMatchInput = { id: 'm1', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'], winner: 'B', picaPicaRounds: [] }
    const rows = computeMatchDeltas(m, before, RULESET_2027)
    const eRaw = expectedScore(1400, 1000) // muy cercano a 1
    const eAdj = 0.25 + 0.5 * eRaw
    const kTeam = 80 // 1v1 en RULESET_2027
    expectCloseTo(rows.find((r) => r.userId === 'a')!.eloTeamDelta, kTeam * (0 - eAdj))
    expectCloseTo(rows.find((r) => r.userId === 'b')!.eloTeamDelta, kTeam * (1 - (1 - eAdj)))
  })

  it('bono de +4 al ganador de un duelo de pica-pica por margen >= 7', () => {
    const before = state({
      a1: { rating: 1000, gamesPlayed: 30 },
      a2: { rating: 1000, gamesPlayed: 30 },
      a3: { rating: 1000, gamesPlayed: 30 },
      b1: { rating: 1000, gamesPlayed: 30 },
      b2: { rating: 1000, gamesPlayed: 30 },
      b3: { rating: 1000, gamesPlayed: 30 },
    })
    const m: EloMatchInput = {
      id: 'm1',
      teamAPlayerIds: ['a1', 'a2', 'a3'],
      teamBPlayerIds: ['b1', 'b2', 'b3'],
      winner: 'A',
      picaPicaRounds: [
        {
          duels: [
            { aId: 'a1', bId: 'b1', aName: 'A1', bName: 'B1', scoreA: 7, scoreB: 0 }, // margen 7: bono
            { aId: 'a2', bId: 'b2', aName: 'A2', bName: 'B2', scoreA: 3, scoreB: 0 }, // margen 3: sin bono
            { aId: 'a3', bId: 'b3', aName: 'A3', bName: 'B3', scoreA: 0, scoreB: 0 }, // no jugado
          ],
        },
      ],
    }
    const rows = computeMatchDeltas(m, before, RULESET_2027)
    // E=0.5 ajustado a 0.5, picaK=16, todos ×1 (30 partidos): sin bono sería
    // 16*0.5=8; con el bono de margen >= 7 queda en 8+4=12.
    expectCloseTo(rows.find((r) => r.userId === 'a1')!.eloPicaDelta, 12)
    expectCloseTo(rows.find((r) => r.userId === 'a2')!.eloPicaDelta, 8)
    expect(rows.find((r) => r.userId === 'a3')!.eloPicaDelta).toBe(0)
  })

  it('bono de +10 al equipo ganador si el perdedor terminó con 15 puntos o menos', () => {
    const m: EloMatchInput = {
      id: 'm1',
      teamAPlayerIds: ['a'],
      teamBPlayerIds: ['b'],
      winner: 'A',
      scoreA: 30,
      scoreB: 15,
      picaPicaRounds: [],
    }
    const rows = computeMatchDeltas(m, new Map(), RULESET_2027)
    // E=0.5, K=80 (1v1), sin multiplicador de jugador nuevo: base = 80*1*0,5 = 40; +10 de bono = 50.
    expectCloseTo(rows.find((r) => r.userId === 'a')!.eloTeamDelta, 50)
  })

  it('no aplica el bono de margen de equipo si el partido no trae scoreA/scoreB', () => {
    const m: EloMatchInput = { id: 'm1', teamAPlayerIds: ['a'], teamBPlayerIds: ['b'], winner: 'A', picaPicaRounds: [] }
    const rows = computeMatchDeltas(m, new Map(), RULESET_2027)
    expectCloseTo(rows.find((r) => r.userId === 'a')!.eloTeamDelta, 40)
  })

  it('no aplica el bono si el perdedor superó los 15 puntos', () => {
    const m: EloMatchInput = {
      id: 'm1',
      teamAPlayerIds: ['a'],
      teamBPlayerIds: ['b'],
      winner: 'A',
      scoreA: 30,
      scoreB: 20,
      picaPicaRounds: [],
    }
    const rows = computeMatchDeltas(m, new Map(), RULESET_2027)
    expectCloseTo(rows.find((r) => r.userId === 'a')!.eloTeamDelta, 40)
  })

  it('sin el multiplicador de jugador nuevo, un debutante y un veterano reciben el mismo delta', () => {
    const before = state({ veterano: { rating: 1000, gamesPlayed: 30 } })
    const m: EloMatchInput = {
      id: 'm1',
      teamAPlayerIds: ['debutante'],
      teamBPlayerIds: ['veterano'],
      winner: 'A',
      picaPicaRounds: [],
    }
    const rows = computeMatchDeltas(m, before, RULESET_2027)
    expectCloseTo(rows.find((r) => r.userId === 'debutante')!.eloTeamDelta, -rows.find((r) => r.userId === 'veterano')!.eloTeamDelta)
    expectCloseTo(rows.find((r) => r.userId === 'debutante')!.eloTeamDelta, 40)
  })
})

describe('ejemplo de "¿Cómo funciona el Elo?" (EloHelpScreen)', () => {
  it('de 1000 pasa a 1046: +24, +10, +8 y +4', () => {
    const duel = (aId: string, bId: string, scoreA: number, scoreB: number) => ({ aId, bId, aName: aId, bName: bId, scoreA, scoreB })
    const rows = computeMatchDeltas(
      {
        id: 'm',
        teamAPlayerIds: ['yo', 'a2', 'a3'],
        teamBPlayerIds: ['b1', 'b2', 'b3'],
        winner: 'A',
        scoreA: 30,
        scoreB: 12,
        picaPicaRounds: [{ duels: [duel('yo', 'b1', 8, 0), duel('a2', 'b2', 0, 0), duel('a3', 'b3', 0, 0)] }],
      },
      new Map(),
      rulesetForYear(2027),
    )
    expect(rows[0]).toMatchObject({ eloTeamDelta: 34, eloPicaDelta: 12, eloAfter: 1046 })
  })
})
