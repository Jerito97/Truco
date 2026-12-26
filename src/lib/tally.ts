// Geometría de un cuadrado de cinco fósforos, en un lienzo de 32 x 32. La usan
// el anotador (SVG) y la imagen para compartir (canvas).
export interface TallySegment {
  x1: number
  y1: number
  x2: number
  y2: number
}

export const TALLY_SIZE = 32

// Se arma en el mismo orden que la cuenta carcelera: izquierda, arriba,
// derecha, abajo, y la diagonal cruza al llegar a 5.
export const TALLY_SEGMENTS: TallySegment[] = [
  { x1: 5, y1: 27, x2: 5, y2: 5 },
  { x1: 5, y1: 5, x2: 27, y2: 5 },
  { x1: 27, y1: 5, x2: 27, y2: 27 },
  { x1: 27, y1: 27, x2: 5, y2: 27 },
  { x1: 5, y1: 5, x2: 27, y2: 27 },
]

// Proporción real de public/matchstick.webp (ancho/alto): la imagen viene
// "parada", con la cabecita arriba, así que cada segmento la escala a su
// largo y la rota para que apunte de un extremo al otro.
const MATCHSTICK_ASPECT = 96 / 220

export function placeMatchstick({ x1, y1, x2, y2 }: TallySegment) {
  const dx = x2 - x1
  const dy = y2 - y1
  const length = Math.hypot(dx, dy)
  return {
    cx: (x1 + x2) / 2,
    cy: (y1 + y2) / 2,
    length,
    width: length * MATCHSTICK_ASPECT,
    angleDeg: (Math.atan2(dx, -dy) * 180) / Math.PI,
  }
}
