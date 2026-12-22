import { describe, expect, it } from 'vitest'
import { winnerHeadline } from './winnerHeadline'

describe('winnerHeadline', () => {
  it('nombra a los jugadores, en plural', () => {
    expect(winnerHeadline('Nosotros', ['Nico', 'Santi', 'Tomi'])).toBe('¡Ganaron Nico, Santi y Tomi!')
  })

  it('en un 1 contra 1 va en singular', () => {
    expect(winnerHeadline('Nico', ['Nico'])).toBe('¡Ganó Nico!')
  })

  it('sin jugadores cargados usa el nombre del equipo', () => {
    expect(winnerHeadline('Ellos', [])).toBe('¡Ganó Ellos!')
  })
})
