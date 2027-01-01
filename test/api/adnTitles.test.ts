import { describe, expect, it } from 'vitest'
import { assignTitles, type TitleMatch } from '../../api/_lib/adnTitles.js'

const NOW = new Date('2027-06-01T12:00:00Z')
let day = 0
// Un partido por día desde el 1/2 del año: [equipo A, equipo B, puntos A, puntos B].
function match(a: string[], b: string[], scoreA: number, scoreB: number, o: Partial<TitleMatch> = {}): TitleMatch {
  return {
    team_a_player_ids: a,
    team_b_player_ids: b,
    team_a_player_names: a,
    team_b_player_names: b,
    score_a: scoreA,
    score_b: scoreB,
    winner: scoreA > scoreB ? 'A' : 'B',
    pica_pica_rounds: [],
    score_events: [],
    elo: [],
    duration_seconds: null,
    played_at: new Date(Date.UTC(2026, 1, 1 + day++, 15)).toISOString(),
    ...o,
  }
}
const times = (n: number, f: (i: number) => TitleMatch) => Array.from({ length: n }, (_, i) => f(i))

describe('assignTitles', () => {
  it('quien jugó 8 y ganó 8 es Imbatible, aunque gane por paliza', () => {
    const titles = assignTitles(times(8, () => match(['quique'], ['monti'], 30, 10)), [], NOW)
    expect(titles.quique).toEqual({ id: 'imbatible', year: 2026, played: 8 })
    expect(titles.monti.id).not.toBe('imbatible')
  })

  it('perder en 2027 no le saca el 2026 invicto', () => {
    const matches = [...times(8, () => match(['quique'], ['monti'], 30, 20)), match(['monti'], ['quique'], 30, 20, { played_at: '2027-03-01T15:00:00Z' })]
    expect(assignTitles(matches, [], NOW).quique).toEqual({ id: 'imbatible', year: 2026, played: 8 })
  })

  it('una derrota en la misma temporada sí', () => {
    const matches = [...times(8, () => match(['quique'], ['monti'], 30, 20)), match(['monti'], ['quique'], 30, 20)]
    expect(assignTitles(matches, [], NOW).quique.id).not.toBe('imbatible')
  })

  it('dos invictos son Imbatible los dos', () => {
    const titles = assignTitles(times(6, () => match(['a', 'b'], ['c', 'd'], 30, 20)), [], NOW)
    expect([titles.a.id, titles.b.id]).toEqual(['imbatible', 'imbatible'])
  })

  it('el 1° es Número uno; 1° e invicto, Imbatible', () => {
    const matches = [...times(6, () => match(['quique'], ['ini'], 30, 20)), ...times(6, (i) => match(['ini'], ['rulo'], i ? 30 : 20, i ? 20 : 30))]
    const firsts = [{ year: 2026, userId: 'ini' }]
    expect(assignTitles(matches, firsts, NOW).ini).toEqual({ id: 'primero', years: [2026] })
    expect(assignTitles(matches, [{ year: 2026, userId: 'quique' }], NOW).quique.id).toBe('imbatible')
  })

  it('con menos de 5 partidos no hay título', () => {
    expect(assignTitles(times(4, () => match(['a'], ['b'], 30, 20)), [], NOW)).toEqual({})
  })

  it('no repite títulos mientras haya', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    const matches = times(60, (i) => {
      const [p, q, r, s] = [0, 1, 2, 3].map((k) => ids[(i * 5 + k * (1 + (i % 2)) + (k > 1 ? 1 : 0)) % 6])
      return new Set([p, q, r, s]).size === 4 ? match([p, q], [r, s], i % 3 ? 30 : 12 + (i % 17), i % 3 ? 8 + (i % 21) : 30) : match([ids[i % 6]], [ids[(i + 1) % 6]], 30, 28)
    })
    const given = Object.values(assignTitles(matches, [], NOW)).map((t) => t.id)
    expect(given).toHaveLength(6)
    expect(new Set(given).size).toBe(6)
  })

  it('en un grupo de 20, ninguno lo tienen más de tres', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const ids = Array.from({ length: 20 }, (_, i) => `p${i}`)
    const matches = times(250, () => {
      const table = [...ids].map((id) => ({ id, k: random() })).sort((a, b) => a.k - b.k).slice(0, 6).map((p) => p.id)
      const low = 8 + Math.floor(random() * 22)
      const won = random() < 0.5
      return match(table.slice(0, 3), table.slice(3), won ? 30 : low, won ? low : 30, { duration_seconds: 3600 + random() * 3000 })
    })
    const count = new Map<string, number>()
    for (const t of Object.values(assignTitles(matches, [], NOW))) count.set(t.id, (count.get(t.id) ?? 0) + 1)
    expect([...count.values()].reduce((a, b) => a + b)).toBe(20)
    expect(Math.max(...count.values())).toBeLessThanOrEqual(3)
  })

  it('un grupo sin partidos no rompe', () => {
    expect(assignTitles([], [], NOW)).toEqual({})
  })
})
