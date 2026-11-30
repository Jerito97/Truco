import { describe, expect, it } from 'vitest'
import {
  INITIAL_ELO,
  eloTierFromRating,
  expectedScore,
  picaKFactor,
  picaMarginMultiplier,
  recomputeEloHistory,
  teamKFactor,
  type EloMatchInput,
} from '../../api/_lib/elo.js'

describe('eloTierFromRating', () => {
  it('reproduce las bandas acordadas', () => {
    expect(eloTierFromRating(919)).toBe(5)
    expect(eloTierFromRating(920)).toBe(4)
    expect(eloTierFromRating(979)).toBe(4)
    expect(eloTierFromRating(980)).toBe(3)
    expect(eloTierFromRating(1029)).toBe(3)
    expect(eloTierFromRating(1030)).toBe(2)
    expect(eloTierFromRating(1099)).toBe(2)
    expect(eloTierFromRating(1100)).toBe(1)
  })
})

describe('expectedScore', () => {
  it('con el mismo rating, espera 0.5', () => {
    expect(expectedScore(1000, 1000)).toBeCloseTo(0.5)
  })

  it('favorece a quien tiene más rating', () => {
    expect(expectedScore(1200, 1000)).toBeGreaterThan(0.5)
    expect(expectedScore(1000, 1200)).toBeLessThan(0.5)
  })
})

describe('teamKFactor', () => {
  it('escalones por partidos jugados, con pica-pica (sin el bonus)', () => {
    expect(teamKFactor(0, true)).toBe(32)
    expect(teamKFactor(4, true)).toBe(32)
    expect(teamKFactor(5, true)).toBe(24)
    expect(teamKFactor(29, true)).toBe(24)
    expect(teamKFactor(30, true)).toBe(16)
  })

  it('+4 cuando el partido NO tuvo pica-pica', () => {
    expect(teamKFactor(0, false)).toBe(36)
    expect(teamKFactor(5, false)).toBe(28)
    expect(teamKFactor(30, false)).toBe(20)
  })
})

describe('picaKFactor', () => {
  it('un solo escalón en CALIBRATION_GAMES cruces', () => {
    expect(picaKFactor(0)).toBe(16)
    expect(picaKFactor(4)).toBe(16)
    expect(picaKFactor(5)).toBe(12)
  })
})

describe('picaMarginMultiplier', () => {
  it('un empate (margen 0) no escala nada', () => {
    expect(picaMarginMultiplier(0)).toBe(1)
  })

  it('escala 5% por punto de diferencia, para cualquiera de los dos lados', () => {
    expect(picaMarginMultiplier(3)).toBeCloseTo(1.15)
    expect(picaMarginMultiplier(-3)).toBeCloseTo(1.15)
    expect(picaMarginMultiplier(8)).toBeCloseTo(1.4)
  })

  it('tiene un tope de 2x a partir de 20 puntos de diferencia', () => {
    expect(picaMarginMultiplier(20)).toBe(2)
    expect(picaMarginMultiplier(35)).toBe(2)
    expect(picaMarginMultiplier(-35)).toBe(2)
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

describe('recomputeEloHistory', () => {
  it('arranca a todos en 1000 y aplica el delta de equipo con K=36 (sin pica-pica)', () => {
    const { ratings, rows } = recomputeEloHistory([match({ id: 'm1' })])
    // E=0.5 para ambos, ganó A: delta A = round(36*0.5)=18, delta B = round(36*-0.5)=-18
    expect(ratings.get('a')).toBe(1018)
    expect(ratings.get('b')).toBe(982)
    expect(rows).toEqual([
      { matchId: 'm1', userId: 'a', eloBefore: 1000, eloTeamDelta: 18, eloPicaDelta: 0, eloAfter: 1018 },
      { matchId: 'm1', userId: 'b', eloBefore: 1000, eloTeamDelta: -18, eloPicaDelta: 0, eloAfter: 982 },
    ])
  })

  it('con pica-pica jugado, el K de equipo baja a 32 (sin el bonus +4)', () => {
    const m = match({
      id: 'm1',
      picaPicaRounds: [{ duels: [{ aId: 'a', bId: 'b', aName: 'A', bName: 'B', scoreA: 5, scoreB: 2 }] }],
    })
    const { rows } = recomputeEloHistory([m])
    const teamRowA = rows.find((r) => r.userId === 'a')!
    expect(teamRowA.eloTeamDelta).toBe(16) // round(32*0.5)
  })

  it('el pica-pica se calcula una sola vez por partido, sumando todas las rondas contra el mismo rival', () => {
    const m = match({
      id: 'm1',
      picaPicaRounds: [
        { duels: [{ aId: 'a', bId: 'b', aName: 'A', bName: 'B', scoreA: 3, scoreB: 5 }] },
        { duels: [{ aId: 'a', bId: 'b', aName: 'A', bName: 'B', scoreA: 4, scoreB: 1 }] },
      ],
    })
    // Neto: a 7 - b 6 => gana a el pica-pica a pesar de haber perdido la primera ronda
    const { rows } = recomputeEloHistory([m])
    const picaRowA = rows.find((r) => r.userId === 'a')!
    const picaRowB = rows.find((r) => r.userId === 'b')!
    expect(picaRowA.eloPicaDelta).toBeGreaterThan(0)
    expect(picaRowB.eloPicaDelta).toBeLessThan(0)
  })

  it('un pica-pica 0-0 (nunca cargado) no mueve el Elo ni cuenta como cruce', () => {
    const m1 = match({
      id: 'm1',
      picaPicaRounds: [{ duels: [{ aId: 'a', bId: 'b', aName: 'A', bName: 'B', scoreA: 0, scoreB: 0 }] }],
    })
    const { rows, picaCruces } = recomputeEloHistory([m1])
    const picaRowA = rows.find((r) => r.userId === 'a')!
    expect(picaRowA.eloPicaDelta).toBe(0)
    expect(picaCruces.get('a')).toBeUndefined()
  })

  it('un pica-pica ganado por mucha diferencia mueve más el Elo que uno apretado (v2)', () => {
    const apretado = match({
      id: 'm1',
      picaPicaRounds: [{ duels: [{ aId: 'a', bId: 'b', aName: 'A', bName: 'B', scoreA: 4, scoreB: 3 }] }],
    })
    const blowout = match({
      id: 'm1',
      picaPicaRounds: [{ duels: [{ aId: 'a', bId: 'b', aName: 'A', bName: 'B', scoreA: 10, scoreB: 1 }] }],
    })
    const apretadoDelta = recomputeEloHistory([apretado]).rows.find((r) => r.userId === 'a')!.eloPicaDelta
    const blowoutDelta = recomputeEloHistory([blowout]).rows.find((r) => r.userId === 'a')!.eloPicaDelta
    expect(blowoutDelta).toBeGreaterThan(apretadoDelta)
  })

  it('un empate en el pica-pica no cambia por el margen (margen siempre 0)', () => {
    const m = match({
      id: 'm1',
      picaPicaRounds: [{ duels: [{ aId: 'a', bId: 'b', aName: 'A', bName: 'B', scoreA: 5, scoreB: 5 }] }],
    })
    const { rows } = recomputeEloHistory([m])
    expect(rows.find((r) => r.userId === 'a')!.eloPicaDelta).toBe(0)
    expect(rows.find((r) => r.userId === 'b')!.eloPicaDelta).toBe(0)
  })

  it('un duelo sin id de alguno de los dos lados se salta (partido viejo sin id guardado)', () => {
    const m = match({
      id: 'm1',
      picaPicaRounds: [{ duels: [{ aName: 'A', bName: 'B', scoreA: 5, scoreB: 1 }] }],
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
    expect(m2RowA.eloBefore).toBe(1018)
    expect(ratings.get('a')).toBe(m2RowA.eloAfter)
  })

  it('el K de equipo usa los partidos previos de CADA jugador, no un contador compartido', () => {
    // "a" ya jugó varios partidos generales, más que CALIBRATION_GAMES (K
    // baja a 24/28), "b" es nuevo (K=32/36)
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
    // Todos arrancan iguales, E=0.5 para ambos equipos: mismo delta dentro de
    // cada equipo (ganador +18, perdedor -18, con K=36 por no haber pica-pica)
    expect(rows.filter((r) => r.userId.startsWith('a')).every((r) => r.eloTeamDelta === 18)).toBe(true)
    expect(rows.filter((r) => r.userId.startsWith('b')).every((r) => r.eloTeamDelta === -18)).toBe(true)
  })
})
