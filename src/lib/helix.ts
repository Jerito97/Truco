// La hélice del ADN: dos cintas doradas y, de escalón, pares de fósforos que
// se tocan por la cabeza. La usan la pantalla (SVG) y la imagen para compartir
// (canvas), en un lienzo de 200 de ancho por el alto que haga falta.

export const HELIX_WIDTH = 200
// Una vuelta entera, con 8 escalones: se repite cada HELIX_TURN.
export const HELIX_TURN = 300
const AMPLITUDE = 62
const CENTER = HELIX_WIDTH / 2
const STEPS = 32

export interface HelixStick {
  // Dónde apoya en la cinta, dónde termina el palito y dónde va la cabeza.
  x1: number
  x2: number
  head: number
  y: number
  // Número de escalón, para elegirle el color.
  index: number
}

export interface HelixStrand {
  path: string
  // Solo el medio, donde pasa por arriba de la otra: ahí lleva borde propio.
  crossing: string
  over: boolean
}

const xAt = (y: number, side: number) => CENTER + side * AMPLITUDE * Math.sin((2 * Math.PI * y) / HELIX_TURN)

export function buildHelix(height: number): { sticks: HelixStick[]; strands: HelixStrand[] } {
  const sticks: HelixStick[] = []
  let index = 0
  for (let i = -10; (i * HELIX_TURN) / 10 < height + HELIX_TURN; i++) {
    // En los cruces las cintas se tocan: ahí no entra un escalón.
    if (((i % 5) + 5) % 5 === 0) continue
    const y = (i * HELIX_TURN) / 10
    const ends = [xAt(y, 1), xAt(y, -1)]
    const middle = (ends[0] + ends[1]) / 2
    for (const x1 of ends) {
      const dir = Math.sign(middle - x1)
      sticks.push({ x1, x2: middle - dir * 9.5, head: middle - dir * 8.5, y, index })
    }
    index++
  }

  const strands: HelixStrand[] = []
  const half = HELIX_TURN / 2
  for (let k = -2; k * half - half / 2 < height + HELIX_TURN; k++) {
    for (const side of [1, -1]) {
      const start = k * half - half / 2
      const line = (from: number, to: number) =>
        'M' +
        Array.from({ length: to - from + 1 }, (_, i) => {
          const y = start + (half * (from + i)) / STEPS
          return `${xAt(y, side).toFixed(1)} ${y.toFixed(1)}`
        }).join('L')
      strands.push({ path: line(0, STEPS + 1), crossing: line(6, STEPS - 6), over: (k % 2 === 0) === (side === 1) })
    }
  }
  return { sticks, strands }
}

export const HELIX_GOLD = ['#f6d978', '#d2a02c', '#8f6512']
export const HELIX_GREY = ['#8d7a5c', '#6d5c42', '#4f412c']
export const HELIX_EDGE = '#2e1a07'
export const HELIX_STICK = '#ecd2a0'
export const HELIX_SHINE = '#fff6d8'
