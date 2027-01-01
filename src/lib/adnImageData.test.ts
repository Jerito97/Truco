import { describe, expect, it } from 'vitest'
import type { Adn } from './adn'
import { sealText, wantedReward, wantedRows } from './adnImageData'

const adn = { busyDay: 6, partner: { name: 'Rulo' }, victim: { name: 'Sofi' }, nemesis: { name: 'Juan Ignacio' }, peak: { elo: 1126 } } as Adn

describe('lo que dicen las imágenes', () => {
  it('"Se busca" con todo', () => {
    expect(wantedRows({ adn }).map((r) => `${r.label}: ${r.value}`)).toEqual([
      'Suele aparecer: los domingos',
      'Cómplice: Rulo',
      'Víctima preferida: Sofi',
      'Solo le tiene miedo a: Juan Ignacio',
    ])
    expect(wantedReward({ adn })).toBe('1.126 de Elo')
  })

  it('el renglón sin dato no sale', () => {
    const bare = { ...adn, busyDay: null, nemesis: null, peak: null }
    expect(wantedRows({ adn: bare }).map((r) => r.label)).toEqual(['Cómplice', 'Víctima preferida'])
    expect(wantedReward({ adn: bare })).toBe('Un asado')
  })

  it('el lunes cuenta como día', () => {
    expect(wantedRows({ adn: { ...adn, busyDay: 0 } })[0].value).toBe('los lunes')
  })

  it('el sello, solo para quien salió primero', () => {
    expect(sealText([])).toBeNull()
    expect(sealText([2026])).toBe('en 2026')
    expect(sealText([2026, 2027])).toBe('2 veces')
  })
})
