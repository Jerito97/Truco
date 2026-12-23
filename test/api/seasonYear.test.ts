import { describe, expect, it } from 'vitest'
import { seasonStart, seasonYearOf, toArgentina } from '../../api/_lib/seasonYear.js'

describe('seasonYear', () => {
  it('un partido del 31/12 a la noche todavía es de esa temporada', () => {
    expect(seasonYearOf('2027-01-01T01:30:00Z')).toBe(2026) // 31/12 22:30 en Argentina
    expect(seasonYearOf('2027-01-01T02:59:59Z')).toBe(2026)
    expect(seasonYearOf('2027-01-01T03:00:00Z')).toBe(2027)
  })

  it('seasonStart coincide con el cambio de año de seasonYearOf', () => {
    expect(seasonStart(2027).toISOString()).toBe('2027-01-01T03:00:00.000Z')
    expect(seasonYearOf(seasonStart(2027))).toBe(2027)
  })

  it('una noche de truco no se parte en dos días a las 21', () => {
    const day = (iso: string) => toArgentina(iso).toISOString().slice(0, 10)
    expect(day('2026-12-17T23:30:00Z')).toBe('2026-12-17') // 20:30
    expect(day('2026-12-18T02:30:00Z')).toBe('2026-12-17') // 23:30
  })
})
