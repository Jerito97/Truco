import { describe, expect, it } from 'vitest'
import type { AdnTitle } from '../../api/_lib/adnTitles'
import { reason, titleView } from './adnTitles'

const ALL: [AdnTitle, string][] = [
  [{ id: 'imbatible', year: 2026, played: 8 }, 'Jugó 8 y ganó los 8 en 2026.'],
  [{ id: 'primero', years: [2026, 2027] }, 'Terminó 1° en 2026 y 2027.'],
  [{ id: 'remontada', count: 1, most: 9 }, 'Dio vuelta un partido que perdía por 9.'],
  [{ id: 'remontada', count: 3, most: 12 }, 'Dio vuelta 3 partidos. En uno perdía por 12.'],
  [{ id: 'batacazo', count: 4 }, 'Ganó 4 veces contra un equipo con más Elo.'],
  [{ id: 'final', count: 5 }, 'Ganó 5 partidos por 3 puntos o menos.'],
  [{ id: 'paliza', count: 9 }, 'En 9 de sus triunfos, el rival no pasó de 10.'],
  [{ id: 'racha', count: 7 }, 'Ganó 7 al hilo.'],
  [{ id: 'mano', won: 6, played: 8 }, 'Ganó el pica-pica en 6 de 8 partidos.'],
  [{ id: 'yunta', partner: 'Rulo', won: 9, played: 11 }, 'Con Rulo ganó 9 de 11.'],
  [{ id: 'yunta', partner: 'Rulo', won: 4, played: 4 }, 'Con Rulo ganó los 4 que jugaron.'],
  [{ id: 'hueso', margin: 4 }, 'Cuando pierde, es por 4 puntos en promedio.'],
  [{ id: 'infaltable', played: 40, of: 50 }, 'Jugó 40 de los 50 partidos del grupo.'],
  [{ id: 'infaltable', played: 90, of: 300 }, 'Jugó 90 partidos, más que el promedio del grupo.'],
  [{ id: 'maraton', minutes: 100 }, 'Sus partidos duran 1 h 40 en promedio.'],
  [{ id: 'maraton', minutes: 65 }, 'Sus partidos duran 1 h 05 en promedio.'],
  [{ id: 'mesa', played: 12, people: 9 }, 'Jugó 12 partidos con 9 personas distintas.'],
]

describe('el porqué de cada título', () => {
  it.each(ALL)('%o', (title, text) => {
    const [self, other] = reason(title) as [string, string]
    expect(other).toBe(text)
    expect(self).not.toBe(other)
    expect(titleView(title, { top: 'mesa' }, 'Mica').title).toBeTruthy()
  })

  it('sin título del grupo va el del porcentaje más alto', () => {
    expect(titleView(null, { top: 'paliza' }, 'Mica').title).toBe('Aplanadora')
  })
})
