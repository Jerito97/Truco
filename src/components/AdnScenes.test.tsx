import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { AdnOwn } from '../lib/adn'
import { firstPhrases, GENE_PHRASES, losePhrases, nemesisPhrases, partnerPhrases, picaPhrases, victimPhrases, winPhrases, type Phrase } from '../lib/adnPhrases'
import { buildOwnScene } from './AdnOwnScene'

afterEach(cleanup)

const OWNS: [AdnOwn, string][] = [
  [{ kind: 'racha', count: 10 }, '10 al hilo'],
  [{ kind: 'dia', day: 3, played: [0, 0, 1, 10, 2, 0, 0], won: [0, 0, 0, 8, 1, 0, 0] }, 'Los jueves'],
  [{ kind: 'largo', minutes: 160, won: false, rivals: ['Rulo', 'Inés'] }, '2 horas 40'],
  [{ kind: 'goleada', mine: 30, theirs: 4, rivals: ['Rulo'] }, '30 a 4'],
  [{ kind: 'gente', names: Array.from({ length: 14 }, (_, i) => `J${i}`) }, '14 personas'],
]

describe('pantalla propia', () => {
  it.each(OWNS)('dibuja %o', (own, title) => {
    for (const self of [true, false]) {
      const scene = buildOwnScene(own, { self, say: (_, list) => (typeof list[0] === 'string' ? list[0] : list[0][self ? 0 : 1]) })
      const { container } = render(<>{scene.content}</>)
      expect(container.querySelector('h2')?.getAttribute('aria-label')).toBe(title)
      expect(container.textContent).not.toMatch(/undefined|NaN/)
      cleanup()
    }
  })
})

describe('frases para los demás', () => {
  it('ninguna le habla de "vos" al que mira', () => {
    const lists: Phrase[][] = [
      partnerPhrases(5, 5), partnerPhrases(8, 10), partnerPhrases(5, 9), victimPhrases(9, 10), victimPhrases(6, 10),
      nemesisPhrases(9, 10), nemesisPhrases(7, 10), nemesisPhrases(5, 9), picaPhrases(2, 1), picaPhrases(1, 1), picaPhrases(1, 2),
      firstPhrases(true), firstPhrases(false), winPhrases(15), winPhrases(20), winPhrases(25), losePhrases(15), losePhrases(20), losePhrases(25),
      ...Object.values(GENE_PHRASES).map((f) => f('Mica')),
    ]
    for (const phrase of lists.flat()) {
      const other = typeof phrase === 'string' ? phrase : phrase[1]
      expect(other).not.toMatch(/\b(vos|te|tu|tus|sos|tenés|ganás|jugás)\b/i)
    }
  })
})
