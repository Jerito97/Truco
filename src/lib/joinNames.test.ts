import { describe, expect, it } from 'vitest'
import { joinNames } from './joinNames'

describe('joinNames', () => {
  it('un solo nombre: tal cual', () => {
    expect(joinNames(['Ana'])).toBe('Ana')
  })

  it('dos nombres: unidos por "y"', () => {
    expect(joinNames(['Ana', 'Bruno'])).toBe('Ana y Bruno')
  })

  it('tres o más: coma entre todos menos el último, "y" antes del último', () => {
    expect(joinNames(['Ana', 'Bruno', 'Cami'])).toBe('Ana, Bruno y Cami')
  })

  it('"y" se vuelve "e" antes de un nombre que empieza con el sonido "i"', () => {
    expect(joinNames(['Ana', 'Inés'])).toBe('Ana e Inés')
    expect(joinNames(['Pav', 'Anga', 'Ini'])).toBe('Pav, Anga e Ini')
    expect(joinNames(['Ana', 'Hilda'])).toBe('Ana e Hilda')
  })

  it('no cambia a "e" si el nombre empieza con el diptongo "hie"/"hia"', () => {
    expect(joinNames(['Ana', 'Hielo'])).toBe('Ana y Hielo')
  })
})
