import { describe, expect, it } from 'vitest'
import { availableShareVariants, wrapBalanced } from './shareImage'

describe('availableShareVariants', () => {
  it('ofrece las 2 cuando hay eventos y duración', () => {
    expect(
      availableShareVariants({ scoreEvents: [{ team: 'A', atSeconds: 5, delta: 1 }], durationSeconds: 120 }),
    ).toEqual(['directo', 'linea-tiempo'])
  })

  it('sin eventos (partido viejo) no ofrece la de línea de tiempo', () => {
    expect(availableShareVariants({ scoreEvents: [], durationSeconds: null })).toEqual(['directo'])
  })

  it('con eventos pero sin duración tampoco la ofrece', () => {
    expect(
      availableShareVariants({ scoreEvents: [{ team: 'A', atSeconds: 5, delta: 1 }], durationSeconds: null }),
    ).toEqual(['directo'])
  })
})

describe('wrapBalanced', () => {
  const measure = (s: string) => s.length

  it('deja en un renglón lo que entra', () => {
    expect(wrapBalanced('¡Ganó Lucho!', 20, measure)).toEqual(['¡Ganó Lucho!'])
  })

  it('reparte parejo en vez de dejar una palabra sola abajo', () => {
    expect(wrapBalanced('¡Ganaron Nico, Santi y Tomi!', 25, measure)).toEqual(['¡Ganaron Nico,', 'Santi y Tomi!'])
  })

  it('una palabra más larga que el ancho queda entera en su renglón', () => {
    expect(wrapBalanced('Ana y Maximiliano', 8, measure)).toEqual(['Ana y', 'Maximiliano'])
  })
})
