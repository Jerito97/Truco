import { describe, expect, it } from 'vitest'
import type { FinishedMatch, ScoreEvent } from '../types'
import { computeAdn, computeOwn, computePeak, computeScores, computeVersus, helixColors, toPercentages, GENES } from './adn'
import { matchGenes, worstMoment } from '../../api/_lib/matchGenes'
import { hoursLine } from '../components/AdnScenes'
import { longText } from '../components/AdnOwnScene'
import { nemesisPhrases, pickPhrase } from './adnPhrases'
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
    expect(hoursLine({ seconds: 60 * 3600, secondsEstimated: true }, U)).toContain('Son unas 60 horas de truco. 2 días y medio ')
    expect(hoursLine({ seconds: 10.9 * 3600, secondsEstimated: false }, U)).toContain('Son 10 horas')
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
    expect(hoursLine({ seconds: hours * 3600, secondsEstimated: true }, U)).toContain(`horas de truco. ${text} `)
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

describe('pantalla propia', () => {
  it('sin nada que se destaque, no hay', () => {
    expect(computeOwn(Array.from({ length: 6 }, () => lost()), U)).toEqual([])
  })

  it('la racha corta al perder', () => {
    const wins = Array.from({ length: 6 }, () => match())
    expect(computeOwn([...wins, lost(), match(), match()], U)).toEqual([{ kind: 'racha', count: 6 }])
  })

  it('el día se cuenta con la hora de Argentina', () => {
    // Las 0:30 UTC del sábado son las 21:30 del viernes acá.
    const fridays = [1, 1, 0, 1, 0, 1, 1].map((w) => (w ? match : lost)({ played_at: '2026-12-05T00:30:00Z' }))
    const mondays = Array.from({ length: 6 }, () => lost({ played_at: '2026-12-07T23:00:00Z' }))
    expect(computeOwn([...fridays, ...mondays], U)).toMatchObject([{ kind: 'dia', day: 4 }])
  })

  it('un partido que quedó abierto no es "el más largo"', () => {
    const own = computeOwn([lost({ duration_seconds: 12 * 3600 }), lost({ duration_seconds: 160 * 60 }), lost()], U)
    expect(own).toMatchObject([{ kind: 'largo', minutes: 160, won: false }])
    expect(longText(160)).toEqual({ hours: '2 horas', rest: '40' })
  })

  it('goleada con el rival en 8 o menos', () => {
    expect(computeOwn([match({ score_b: 4 }), lost(), match({ score_b: 9 })], U)).toMatchObject([{ kind: 'goleada', mine: 30, theirs: 4 }])
  })

  it('si se destacan dos cosas, van las dos', () => {
    const kinds = computeOwn([...Array.from({ length: 8 }, () => match()), match({ score_b: 2 })], U).map((o) => o.kind)
    expect(kinds.sort()).toEqual(['goleada', 'racha'])
  })
})

describe('su historia', () => {
  const day = (n: number, year = 2026) => `${year}-08-${String(n).padStart(2, '0')}T23:00:00Z`
  const elo = (before: number, after: number) => [{ user_id: U, elo_before: before, elo_team_delta: after - before, elo_pica_delta: 0, elo_after: after }]
  const season = [
    match({ played_at: day(5), elo: elo(1060, 1040) }),
    match({ played_at: day(4), elo: elo(1090, 1060) }),
    match({ played_at: day(3), elo: elo(1050, 1090) }),
    match({ played_at: day(2), elo: elo(1020, 1050) }),
    lost({ played_at: day(1), score_a: 18, elo: elo(1000, 1020) }),
  ]

  it('el primero es el más viejo', () => {
    expect(computeAdn(season, U)?.first).toMatchObject({ playedAt: day(1), won: false, mine: 18, theirs: 30 })
  })

  it('el Elo de "hoy" es el de la temporada que se está jugando', () => {
    expect(computePeak(season, U, new Date('2026-12-31T12:00:00Z'))).toMatchObject({ elo: 1090, playedAt: day(3), last: 1040, current: true, peakIndex: 3 })
    expect(computePeak(season, U, new Date('2027-01-02T12:00:00Z'))).toMatchObject({ elo: 1090, season: 2026, current: false })
  })

  it('sin Elo, o si nunca pasó de 1000, no hay mejor momento', () => {
    expect(computePeak(season.map((m) => ({ ...m, elo: [] })), U, new Date())).toBeNull()
    expect(computePeak(season.map((m) => ({ ...m, elo: elo(1000, 980) })), U, new Date())).toBeNull()
  })

  it('promedia por separado lo que gana y lo que pierde', () => {
    const list = [match({ score_b: 10 }), match({ score_b: 20 }), match({ score_b: 21 }), lost(), lost()]
    expect(computeScores(list, U)).toEqual({ won: { mine: 30, theirs: 17 }, lost: null })
  })
})

describe('frases', () => {
  it('a cada uno le toca siempre la misma, y no a todos la misma', () => {
    const say = (id: string) => pickPhrase(nemesisPhrases(7, 10), id, 'pesadilla', false)
    expect(say('ana')).toBe(say('ana'))
    expect(new Set(Array.from({ length: 30 }, (_, i) => say(`jugador-${i}`))).size).toBe(4)
  })

  it('cambia según qué tan feo es el número', () => {
    expect(nemesisPhrases(9, 10)).not.toEqual(nemesisPhrases(4, 7))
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
