import { describe, expect, it } from 'vitest'
import { seasonText } from '../components/AdnSeasonScene'
import { firstPlaceYears, seasonPlaces, type Podium } from './podiums'

const podium = (year: number, ids: string[], of = 14): Podium => ({ year, of, top: ids.map((userId, i) => ({ userId, name: userId, elo: 1184 - i * 11 })) })
const text = (list: Podium[], id: string) => seasonText(seasonPlaces(list, id), false, 'Listo.')

describe('puestos por temporada', () => {
  it('primero una vez', () => {
    expect(text([podium(2026, ['ana', 'beto', 'caro'])], 'ana')).toBe('Terminó arriba de todos, con 1.184 de Elo. Listo.')
  })

  it('tercero: cuánto le faltó', () => {
    expect(text([podium(2026, ['ana', 'beto', 'caro'])], 'caro')).toBe('Terminó en el podio, a 22 puntos del primer puesto.')
  })

  it('del cuarto para abajo, o último de la tabla, nada', () => {
    expect(seasonPlaces([podium(2026, ['ana', 'beto', 'caro'])], 'dani')).toEqual([])
    expect(seasonPlaces([podium(2026, ['ana', 'beto', 'caro'], 3)], 'caro')).toEqual([])
  })

  it('cuenta la mejor y nombra las otras', () => {
    const list = [podium(2027, ['beto', 'caro', 'ana']), podium(2026, ['ana', 'beto', 'caro'])]
    expect(seasonPlaces(list, 'ana')[0].podium.year).toBe(2026)
    expect(text(list, 'ana')).toBe('Terminó arriba de todos, con 1.184 de Elo. Listo. En 2027, 3°.')
  })

  it('primero dos veces', () => {
    const list = [podium(2027, ['ana', 'beto', 'caro']), podium(2026, ['ana', 'beto', 'caro'])]
    expect(firstPlaceYears(seasonPlaces(list, 'ana'))).toEqual([2026, 2027])
    expect(text(list, 'ana')).toBe('Listo.')
  })
})
