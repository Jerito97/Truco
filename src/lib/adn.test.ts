import { describe, expect, it } from 'vitest'
import type { FinishedMatch, ScoreEvent } from '../types'
import { computeAdn, computeVersus, helixColors, matchGenes, toPercentages, worstMoment, GENES } from './adn'
import { hoursLine } from '../components/AdnScenes'
import { buildHelix } from './helix'

const U = 'yo'
const run = (...steps: ['A' | 'B', number][]): ScoreEvent[] => steps.map(([team, delta], i) => ({ team, delta, atSeconds: i * 60 }))

function match(o: Partial<FinishedMatch> = {}): FinishedMatch {
  return {
    id: 'm',
    played_at: '2026-01-01T00:00:00.000Z',
    team_a_name: 'A',
    team_b_name: 'B',
    team_a_player_ids: [U],
    team_b_player_ids: ['rulo'],
    team_a_player_names: ['Yo'],
    team_b_player_names: ['Rulo'],
    score_a: 30,
    score_b: 20,
    winner: 'A',
    pica_pica_played: false,
    pica_pica_total_a: 0,
    pica_pica_total_b: 0,
    pica_pica_rounds: [],
    duration_seconds: null,
    score_events: [],
    elo: [],
    ...o,
  }
}
const lost = (o: Partial<FinishedMatch> = {}) => match({ score_a: 20, score_b: 30, winner: 'B', ...o })
const comebackEvents = run(['A', 10], ['B', 20], ['A', 20], ['B', 8])

describe('genes de un partido', () => {
  it('ganar 30 a 28 después de ir 10 abajo suma a remontada y a final apretado', () => {
    expect(matchGenes(match({ score_b: 28, score_events: comebackEvents }), U)).toEqual(['remontada', 'final'])
  })

  it('la misma remontada no cuenta para el que perdió', () => {
    expect(matchGenes(match({ score_b: 28, score_events: comebackEvents }), 'rulo')).toEqual(['mesa'])
  })

  it('un punto a punto que no llega al resultado final no se usa', () => {
    expect(worstMoment(match({ score_b: 28, score_events: run(['B', 20]) }), 'A')).toBeNull()
  })

  it('paliza con 15 o menos, y batacazo contra más Elo', () => {
    const elo = [
      { user_id: U, elo_before: 1000, elo_team_delta: 0, elo_pica_delta: 0, elo_after: 1000 },
      { user_id: 'rulo', elo_before: 1040, elo_team_delta: 0, elo_pica_delta: 0, elo_after: 1000 },
    ]
    expect(matchGenes(match({ score_b: 15, elo }), U)).toEqual(['batacazo', 'paliza'])
    expect(matchGenes(match({ score_b: 16, elo: [elo[0]] }), U)).toEqual(['mesa'])
  })

  it('ganar el pica-pica cuenta aunque se pierda el partido', () => {
    const pica_pica_rounds = [{ duels: [{ aId: U, bId: 'rulo', aName: 'Yo', bName: 'Rulo', scoreA: 4, scoreB: 1 }] }]
    expect(matchGenes(lost({ pica_pica_rounds }), U)).toEqual(['mano'])
  })
})

describe('computeAdn', () => {
  it('con 4 partidos todavía no hay ADN', () => {
    expect(computeAdn(Array.from({ length: 4 }, () => match()), U)).toBeNull()
  })

  it('perder todos los partidos da Pata de la mesa y una pesadilla, sin cliente', () => {
    const adn = computeAdn(Array.from({ length: 5 }, () => lost()), U)!
    expect(adn.mix).toEqual([{ gene: 'mesa', pct: 100 }])
    expect(adn.nemesis).toEqual({ name: 'Rulo', played: 5, lost: 5 })
    expect(adn.victim).toBeNull()
    expect(adn.comeback).toBeNull()
  })

  it('unos pocos partidos especiales pesan más que muchos comunes', () => {
    const adn = computeAdn([match({ score_b: 10 }), match({ score_b: 12 }), ...Array.from({ length: 8 }, () => lost())], U)!
    expect(adn.top).toBe('paliza')
  })

  it('elige la remontada más grande y a los partidos sin duración les pone 1 h 15', () => {
    const big = match({ id: 'grande', score_b: 28, score_events: comebackEvents, duration_seconds: 3600 })
    const small = match({ id: 'chica', score_events: run(['B', 8], ['A', 30], ['B', 12]) })
    const adn = computeAdn([small, big, match(), match(), match()], U)!
    expect(adn.comeback).toMatchObject({ mine: 10, theirs: 20, match: { id: 'grande' } })
    expect(adn.seconds).toBe(3600 + 4 * 75 * 60)
    expect(adn.secondsEstimated).toBe(true)
  })
})

describe('horas', () => {
  it('con partidos sin duración dice "unas"; con todas, el número justo', () => {
    expect(hoursLine({ seconds: 60 * 3600, secondsEstimated: true })).toBe('Son unas 60 horas de truco. 2 días y medio sin levantarse de la mesa.')
    expect(hoursLine({ seconds: 10.9 * 3600, secondsEstimated: false })).toContain('Son 10 horas')
  })
})

describe('días en la mesa', () => {
  it.each([
    [24, 'Un día entero'],
    [26, 'Más de un día entero'],
    [33, 'Casi un día y medio'],
    [45, 'Casi 2 días enteros'],
    [48, '2 días enteros'],
    [62, 'Más de 2 días y medio'],
  ])('%i horas: %s', (hours, text) => {
    expect(hoursLine({ seconds: hours * 3600, secondsEstimated: true })).toContain(`horas de truco. ${text} sin`)
  })
})

describe('mezcla', () => {
  it('los porcentajes suman 100 y en un empate va primero el más raro', () => {
    const mix = toPercentages({ remontada: 1, batacazo: 0, final: 1, paliza: 1, mano: 0, mesa: 0 })
    expect(mix.reduce((s, m) => s + m.pct, 0)).toBe(100)
    expect(mix[0].gene).toBe('remontada')
  })

  it('reparte 8 colores según la mezcla', () => {
    const colors = helixColors([{ gene: 'mano', pct: 75 }, { gene: 'mesa', pct: 25 }])
    expect(colors.filter((c) => c === GENES.mano.color)).toHaveLength(6)
    expect(colors).toHaveLength(8)
  })

  it('la hélice tiene 8 escalones por vuelta, para que los colores se repitan justo', () => {
    const at = (y: number) => buildHelix(900).sticks.find((s) => s.y === y)!.index
    expect(at(330) - at(30)).toBe(8)
  })
})

describe('computeVersus', () => {
  it('cuenta desde el lado de quien mira', () => {
    const matches = [match(), match(), lost(), match({ team_a_player_ids: [U, 'rulo'], team_b_player_ids: ['x'] })]
    expect(computeVersus(matches, U, 'rulo')).toEqual({ against: { won: 1, lost: 2 }, together: { played: 1, won: 1 } })
  })

  it('null si nunca jugaron', () => {
    expect(computeVersus([match()], U, 'otro')).toBeNull()
  })
})
