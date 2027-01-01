import type { PicaPicaDuelResult, ScoreEvent } from '../types'
import { TARGET_SCORE } from '../types'
import { buildProgressionSeries, buildTimeTicks } from './scoreProgression'
import { formatDuration } from './formatDuration'
import { formatDate } from './formatDate'
import { joinNames } from './joinNames'
import { winnerHeadline } from './winnerHeadline'
import { placeMatchstick, TALLY_SEGMENTS, TALLY_SIZE } from './tally'

// Solo lo que hace falta para dibujar la imagen: así sirve tanto para el
// partido activo (resumen al terminar) como para uno ya guardado en el
// Historial, sin acoplarse a ActiveMatch ni a FinishedMatch.
export interface ShareableMatch {
  teamAName: string
  teamBName: string
  teamAPlayerNames: string[]
  teamBPlayerNames: string[]
  scoreA: number
  scoreB: number
  playedAt: string
  scoreEvents: ScoreEvent[]
  durationSeconds: number | null
  // Ya agregado por pareja a lo largo de todo el partido (ver
  // aggregatePicaPicaRounds): lista vacía si no se jugó pica-pica.
  picaPicaDuels: PicaPicaDuelResult[]
}

export type ShareVariant = 'directo' | 'linea-tiempo'

const VARIANT_ORDER: ShareVariant[] = ['directo', 'linea-tiempo']

export const SHARE_VARIANT_TITLE: Record<ShareVariant, string> = {
  directo: 'El resultado',
  'linea-tiempo': 'Cómo fue',
}

// "Cómo fue" (la línea de tiempo) necesita datos que los partidos guardados antes de
// este campo no tienen (ver ScoreEvent en types.ts): ahí no se ofrece.
export function availableShareVariants(match: Pick<ShareableMatch, 'scoreEvents' | 'durationSeconds'>): ShareVariant[] {
  const hasTimeline =
    match.scoreEvents.length > 0 && typeof match.durationSeconds === 'number' && match.durationSeconds > 0
  return VARIANT_ORDER.filter((v) => v !== 'linea-tiempo' || hasTimeline)
}

// Dibujado a mano en canvas (en vez de renderizar el DOM a imagen) para no
// sumar una librería aparte. Los colores y materiales son los de src/index.css
// (madera, bandeja, paneles): si cambian allá, conviene cambiarlos acá.
export const PAPER_50 = '#fdf6e6'
export const PAPER_100 = '#f5e8cc'
export const EMBER_400 = '#f0cb62'
const EMBER_500 = '#d2a92c'
const SKY_400 = '#5aa2f5'
const LINE = 'rgba(255, 220, 160, 0.16)'

export const poster = (px: number) => `400 ${px}px Rye, Georgia, serif`
export const sans = (px: number, weight = 400) => `${weight} ${px}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`

// Formato historia (9:16, como Instagram/WhatsApp Stories), no cuadrado: es
// lo que la gente realmente comparte hoy.
export const WIDTH = 1080
export const HEIGHT = 1920
export const MARGIN = 70
const CENTER = WIDTH / 2

export interface Assets {
  wood: HTMLImageElement | null
  logo: HTMLImageElement | null
  matchstick: HTMLImageElement | null
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    // Sin una imagen se dibuja igual lo demás: mejor eso que no poder compartir.
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export async function loadAssets(): Promise<Assets> {
  const [wood, logo, matchstick] = await Promise.all([
    loadImage('/madera.webp'),
    loadImage('/home-hero.webp'),
    loadImage('/matchstick.webp'),
    // El canvas no espera a la fuente: si no está lista, dibuja con otra.
    document.fonts?.load(poster(80)).catch(() => undefined),
  ])
  return { wood, logo, matchstick }
}

export async function generateShareImageBlob(match: ShareableMatch, variant: ShareVariant): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const assets = await loadAssets()
  drawTable(ctx, assets)
  const blocks = variant === 'linea-tiempo' ? timelineBlocks(ctx, match, assets) : resultBlocks(ctx, match, assets)
  layOut(blocks)
  drawFooter(ctx, match)

  // JPG y no PNG: con la veta de la madera, el PNG pesa varias veces más.
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
}

// ---------- Armado ----------

// Cada parte de la imagen sabe su alto y cómo dibujarse a partir de un "y".
interface Block {
  height: number
  draw: (y: number) => void
}

const TOP = 70
const BOTTOM = HEIGHT - 146

// Reparte el lugar que sobra entre las partes (con un tope, y lo que quede se
// va mitad arriba y mitad abajo): así un 1 contra 1 sin pica-pica y un 3
// contra 3 con todo quedan igual de equilibrados.
function layOut(blocks: Block[]) {
  const content = blocks.reduce((sum, b) => sum + b.height, 0)
  const free = BOTTOM - TOP - content
  const gap = Math.max(20, Math.min(84, free / (blocks.length - 1)))
  let y = TOP + Math.max(0, (free - gap * (blocks.length - 1)) / 2)
  for (const block of blocks) {
    block.draw(y)
    y += block.height + gap
  }
}

// Con pica-pica hay una parte más para meter: el resto se achica un poco para
// que siga habiendo aire entre una y otra.
function resultBlocks(ctx: CanvasRenderingContext2D, match: ShareableMatch, assets: Assets): Block[] {
  const hasPicaPica = match.picaPicaDuels.length > 0
  const blocks = [
    logoBlock(ctx, assets, hasPicaPica ? 340 : 430),
    headlineBlock(ctx, match, hasPicaPica ? 82 : 92),
    scoresBlock(ctx, match, hasPicaPica ? 220 : 270, [EMBER_400, EMBER_400]),
    tallyBlock(ctx, match, assets),
  ]
  if (hasPicaPica) blocks.push(picaPicaBlock(ctx, match))
  return blocks
}

function timelineBlocks(ctx: CanvasRenderingContext2D, match: ShareableMatch, assets: Assets): Block[] {
  const hasPicaPica = match.picaPicaDuels.length > 0
  const above = [
    logoBlock(ctx, assets, hasPicaPica ? 270 : 340),
    headlineBlock(ctx, match, hasPicaPica ? 72 : 80),
    // Cada puntaje del color de su línea: hace de referencia del gráfico.
    scoresBlock(ctx, match, hasPicaPica ? 150 : 180, [EMBER_400, SKY_400]),
  ]
  const below = hasPicaPica ? [picaPicaBlock(ctx, match)] : []
  // El gráfico se queda con todo el lugar que sobra.
  const rest = [...above, ...below]
  const available = BOTTOM - TOP - rest.reduce((sum, b) => sum + b.height, 0) - rest.length * 44
  return [...above, chartBlock(ctx, match, Math.max(420, Math.min(820, available))), ...below]
}

// ---------- Materiales ----------

export function drawTable(ctx: CanvasRenderingContext2D, { wood }: Assets) {
  const base = ctx.createLinearGradient(0, 0, 0, HEIGHT)
  base.addColorStop(0, '#2b1809')
  base.addColorStop(0.55, '#1a0f06')
  base.addColorStop(1, '#110a04')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  if (wood) ctx.drawImage(wood, 0, 0, WIDTH, HEIGHT)

  // La luz cálida de arriba.
  ctx.save()
  ctx.scale(1, 1.05)
  const glow = ctx.createRadialGradient(CENTER, 0, 0, CENTER, 0, 1000)
  glow.addColorStop(0, 'rgba(226, 150, 62, 0.4)')
  glow.addColorStop(0.52, 'rgba(150, 84, 28, 0.15)')
  glow.addColorStop(1, 'rgba(150, 84, 28, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  ctx.restore()
}

export function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// Una pieza de madera apoyada en la mesa (.panel).
function drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save()
  const fill = ctx.createLinearGradient(0, y, 0, y + h)
  fill.addColorStop(0, 'rgba(80, 48, 21, 0.95)')
  fill.addColorStop(1, 'rgba(52, 30, 13, 0.95)')
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 18
  ctx.fillStyle = fill
  roundedRect(ctx, x, y, w, h, 40)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  const edge = ctx.createLinearGradient(0, y, 0, y + h)
  edge.addColorStop(0, 'rgba(255, 226, 176, 0.34)')
  edge.addColorStop(0.2, 'rgba(255, 220, 160, 0.1)')
  edge.addColorStop(1, 'rgba(255, 220, 160, 0.06)')
  ctx.strokeStyle = edge
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.restore()
}

// El hueco oscuro donde van los fósforos (.bandeja).
function drawTray(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save()
  const fill = ctx.createLinearGradient(0, y, 0, y + h)
  fill.addColorStop(0, 'rgba(10, 5, 2, 0.86)')
  fill.addColorStop(0.18, 'rgba(14, 8, 3, 0.72)')
  fill.addColorStop(1, 'rgba(22, 13, 6, 0.62)')
  ctx.fillStyle = fill
  roundedRect(ctx, x, y, w, h, 48)
  ctx.fill()
  const edge = ctx.createLinearGradient(0, y, 0, y + h)
  edge.addColorStop(0, 'rgba(0, 0, 0, 0.7)')
  edge.addColorStop(0.7, 'rgba(255, 226, 176, 0.05)')
  edge.addColorStop(1, 'rgba(255, 226, 176, 0.28)')
  ctx.strokeStyle = edge
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.restore()
}

function drawSun(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = EMBER_500
  for (let i = 0; i < 12; i++) {
    ctx.beginPath()
    ctx.moveTo(0, -r)
    ctx.lineTo(r * 0.14, -r * 0.5)
    ctx.lineTo(-r * 0.14, -r * 0.5)
    ctx.fill()
    ctx.rotate(Math.PI / 6)
  }
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2)
  ctx.fillStyle = '#1a1108'
  ctx.fill()
  ctx.strokeStyle = EMBER_500
  ctx.lineWidth = r * 0.09
  ctx.stroke()
  ctx.restore()
}

// ---------- Texto ----------

interface TextOptions {
  font: string
  color: string
  align?: CanvasTextAlign
  alpha?: number
  shadow?: boolean
}

export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, o: TextOptions) {
  ctx.save()
  ctx.font = o.font
  ctx.fillStyle = o.color
  ctx.textAlign = o.align ?? 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.globalAlpha = o.alpha ?? 1
  if (o.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)'
    ctx.shadowBlur = 14
    ctx.shadowOffsetY = 6
  }
  ctx.fillText(text, x, y)
  ctx.restore()
}

// Achica la fuente hasta que el texto entre en maxWidth (nombres de equipo o
// de jugadores largos no se salen de la imagen), en vez de truncar con "...".
export function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startPx: number,
  minPx: number,
  fontSpec: (px: number) => string,
): string {
  let px = startPx
  ctx.font = fontSpec(px)
  while (ctx.measureText(text).width > maxWidth && px > minPx) {
    px -= 1
    ctx.font = fontSpec(px)
  }
  return fontSpec(px)
}

// Corta en renglones parejos: busca cuántos hacen falta y después el ancho más
// angosto que no suma otro, para que no quede una palabra sola abajo.
export function wrapBalanced(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const words = text.split(' ')
  const wrap = (limit: number) => {
    const lines: string[] = []
    let line = ''
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (line && measure(next) > limit) {
        lines.push(line)
        line = word
      } else {
        line = next
      }
    }
    return [...lines, line]
  }
  const best = wrap(maxWidth)
  let lines = best
  for (let limit = maxWidth; limit > maxWidth * 0.4; limit -= maxWidth * 0.02) {
    const tighter = wrap(limit)
    if (tighter.length > best.length) break
    lines = tighter
  }
  return lines
}

// ---------- Partes ----------

function aWinsOf(match: ShareableMatch): boolean {
  return match.scoreA >= match.scoreB
}

function logoBlock(ctx: CanvasRenderingContext2D, { logo }: Assets, width: number): Block {
  if (!logo) {
    return { height: 90, draw: (y) => drawText(ctx, 'OSOBUCO', CENTER, y + 70, { font: poster(72), color: EMBER_400 }) }
  }
  const height = (width * logo.naturalHeight) / logo.naturalWidth
  return {
    height,
    draw: (y) => {
      ctx.save()
      ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'
      ctx.shadowBlur = 36
      ctx.shadowOffsetY = 18
      ctx.drawImage(logo, CENTER - width / 2, y, width, height)
      ctx.restore()
    },
  }
}

function headlineBlock(ctx: CanvasRenderingContext2D, match: ShareableMatch, startPx: number): Block {
  const text = aWinsOf(match)
    ? winnerHeadline(match.teamAName, match.teamAPlayerNames)
    : winnerHeadline(match.teamBName, match.teamBPlayerNames)
  const maxWidth = WIDTH - MARGIN * 2
  let px = startPx
  let lines: string[]
  for (;;) {
    ctx.font = poster(px)
    const measure = (s: string) => ctx.measureText(s).width
    lines = wrapBalanced(text, maxWidth, measure)
    const fits = lines.length <= 2 && lines.every((l) => measure(l) <= maxWidth)
    if (fits || px <= 44) break
    px -= 2
  }
  const lineHeight = px * 1.2
  return {
    height: lineHeight * lines.length,
    draw: (y) =>
      lines.forEach((line, i) =>
        drawText(ctx, line, CENTER, y + lineHeight * i + px * 0.92, { font: poster(px), color: EMBER_400, shadow: true }),
      ),
  }
}

// Los dos equipos lado a lado, siempre A a la izquierda (como en el anotador).
// El que perdió va apagado.
function scoresBlock(
  ctx: CanvasRenderingContext2D,
  match: ShareableMatch,
  scorePx: number,
  colors: [string, string],
): Block {
  const sameColor = colors[0] === colors[1]
  const colWidth = CENTER - MARGIN - 40
  const sides = [
    { name: match.teamAName, players: match.teamAPlayerNames, score: match.scoreA, won: aWinsOf(match) },
    { name: match.teamBName, players: match.teamBPlayerNames, score: match.scoreB, won: !aWinsOf(match) },
  ]
  const nameH = 58
  const scoreH = scorePx * 0.98
  // Los jugadores van en un renglón si entran a buen tamaño, y si no en dos.
  // En un 1 contra 1 el equipo ya se llama como el jugador: ahí no se repite.
  const playersPx = 34
  const playerLines = sides.map((side) => {
    const names = joinNames(side.players)
    if (names === side.name) return []
    ctx.font = sans(playersPx, 600)
    return wrapBalanced(names, colWidth, (text) => ctx.measureText(text).width)
  })
  const playersLineH = 42
  const maxLines = Math.max(...playerLines.map((lines) => lines.length))
  const playersH = maxLines > 0 ? 12 + playersLineH * maxLines : 0

  return {
    height: nameH + scoreH + playersH,
    draw: (y) => {
      sides.forEach((side, i) => {
        const x = i === 0 ? MARGIN + colWidth / 2 : WIDTH - MARGIN - colWidth / 2
        const dim = side.won ? 1 : 0.6
        drawText(ctx, side.name, x, y + 44, {
          font: fitFont(ctx, side.name, colWidth, 50, 26, poster),
          color: PAPER_50,
          alpha: side.won ? 1 : 0.75,
          shadow: true,
        })
        drawText(ctx, String(side.score), x, y + nameH + scorePx * 0.84, {
          font: poster(scorePx),
          color: sameColor && !side.won ? PAPER_100 : colors[i],
          alpha: sameColor ? dim : 1,
          shadow: true,
        })
        playerLines[i].forEach((line, n) =>
          drawText(ctx, line, x, y + nameH + scoreH + 40 + playersLineH * n, {
            font: fitFont(ctx, line, colWidth, playersPx, 20, (px) => sans(px, 600)),
            color: PAPER_100,
            alpha: side.won ? 0.95 : 0.7,
          }),
        )
      })
      drawSun(ctx, CENTER, y + nameH + scorePx * 0.48, 38)
    },
  }
}

// El anotador tal como quedó: arriba las malas, abajo las buenas.
function tallyBlock(ctx: CanvasRenderingContext2D, match: ShareableMatch, { matchstick }: Assets): Block {
  const box = 134
  const rowH = 142
  const pad = 26
  const height = pad * 2 + rowH * 2 + 16
  const width = WIDTH - MARGIN * 2

  const drawTally = (count: number, x: number, y: number) => {
    const k = box / TALLY_SIZE
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(k, k)
    ctx.strokeStyle = 'rgba(234, 212, 163, 0.26)'
    ctx.lineWidth = 0.8
    ctx.setLineDash([2, 3])
    ctx.strokeRect(5, 5, 22, 22)
    ctx.setLineDash([])
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)'
    ctx.shadowBlur = 5
    ctx.shadowOffsetY = 4
    for (const segment of TALLY_SEGMENTS.slice(0, count)) {
      const m = placeMatchstick(segment)
      ctx.save()
      ctx.translate(m.cx, m.cy)
      ctx.rotate((m.angleDeg * Math.PI) / 180)
      if (matchstick) {
        ctx.drawImage(matchstick, -m.width / 2, -m.length / 2, m.width, m.length)
      } else {
        ctx.fillStyle = PAPER_100
        ctx.fillRect(-0.6, -m.length / 2, 1.2, m.length)
      }
      ctx.restore()
    }
    ctx.restore()
  }

  return {
    height,
    draw: (y) => {
      drawTray(ctx, MARGIN, y, width, height)
      const midY = y + height / 2
      const colWidth = width / 2
      ;[match.scoreA, match.scoreB].forEach((score, side) => {
        const startX = MARGIN + side * colWidth + (colWidth - box * 3) / 2
        for (let i = 0; i < 6; i++) {
          const count = Math.max(0, Math.min(5, score - i * 5))
          const rowY = i < 3 ? midY - 8 - rowH + (rowH - box) / 2 : midY + 8 + (rowH - box) / 2
          drawTally(count, startX + (i % 3) * box, rowY)
        }
      })
      ctx.save()
      ctx.strokeStyle = 'rgba(243, 229, 195, 0.32)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(MARGIN + 30, midY)
      ctx.lineTo(WIDTH - MARGIN - 30, midY)
      ctx.moveTo(CENTER, y + 30)
      ctx.lineTo(CENTER, y + height - 30)
      ctx.stroke()
      ctx.restore()
      drawSun(ctx, CENTER, midY, 28)
    },
  }
}

// Los mano a mano, uno por renglón, con el puntaje siempre en el centro.
function picaPicaBlock(ctx: CanvasRenderingContext2D, match: ShareableMatch): Block {
  const rowH = 54
  const height = 88 + rowH * match.picaPicaDuels.length + 18
  const width = WIDTH - MARGIN * 2
  return {
    height,
    draw: (y) => {
      drawPanel(ctx, MARGIN, y, width, height)
      drawText(ctx, 'Pica-pica', CENTER, y + 58, { font: poster(38), color: EMBER_400 })
      match.picaPicaDuels.forEach((d, i) => {
        const rowY = y + 88 + rowH * i + 36
        const nameWidth = width / 2 - 130
        const name = (text: string, won: boolean, align: 'left' | 'right') =>
          drawText(ctx, text, align === 'right' ? CENTER - 90 : CENTER + 90, rowY, {
            font: fitFont(ctx, text, nameWidth, 36, 22, (px) => sans(px, won ? 700 : 400)),
            color: won ? EMBER_400 : PAPER_100,
            align,
            alpha: won ? 1 : 0.8,
          })
        name(d.aName, d.scoreA > d.scoreB, 'right')
        name(d.bName, d.scoreB > d.scoreA, 'left')
        drawText(ctx, `${d.scoreA} - ${d.scoreB}`, CENTER, rowY, { font: sans(36, 700), color: PAPER_50 })
      })
    },
  }
}

function drawFooter(ctx: CanvasRenderingContext2D, match: ShareableMatch) {
  const extra = match.durationSeconds ? `${formatDuration(match.durationSeconds)} de partido` : `Partido a ${TARGET_SCORE}`
  drawText(ctx, `${formatDate(match.playedAt)}  ·  ${extra}`, CENTER, HEIGHT - 76, {
    font: sans(32, 500),
    color: PAPER_100,
    alpha: 0.65,
  })
}

function chartBlock(ctx: CanvasRenderingContext2D, match: ShareableMatch, height: number): Block {
  return {
    height,
    draw: (y) => {
      drawPanel(ctx, MARGIN, y, WIDTH - MARGIN * 2, height)
      drawChart(ctx, match, match.durationSeconds ?? 0, {
        left: MARGIN + 84,
        top: y + 50,
        right: WIDTH - MARGIN - 50,
        bottom: y + height - 78,
      })
    },
  }
}

function drawChart(
  ctx: CanvasRenderingContext2D,
  match: ShareableMatch,
  duration: number,
  plot: { left: number; top: number; right: number; bottom: number },
) {
  const { left, top, right, bottom } = plot
  const mapX = (t: number) => left + (t / duration) * (right - left)
  const mapY = (v: number) => bottom - (v / TARGET_SCORE) * (bottom - top)
  const axis = (text: string, x: number, y: number, align: CanvasTextAlign, weight = 500) =>
    drawText(ctx, text, x, y, { font: sans(26, weight), color: PAPER_100, align, alpha: weight > 500 ? 0.9 : 0.6 })

  ctx.save()
  ctx.lineWidth = 2
  for (const v of [0, 5, 10, 15, 20, 25, 30]) {
    // La raya del medio es donde empiezan las buenas: un poco más marcada.
    ctx.strokeStyle = v === TARGET_SCORE / 2 ? 'rgba(255, 220, 160, 0.4)' : LINE
    ctx.beginPath()
    ctx.moveTo(left, mapY(v))
    ctx.lineTo(right, mapY(v))
    ctx.stroke()
    if (v % 10 === 0) axis(String(v), left - 20, mapY(v) + 9, 'right')
  }
  ctx.restore()
  for (const t of buildTimeTicks(duration)) axis(`${Math.round(t / 60)}m`, mapX(t), bottom + 46, t === 0 ? 'left' : 'center')
  axis(formatDuration(duration), right, bottom + 46, 'right', 700)

  const lines = [
    { team: 'A' as const, color: EMBER_400, won: aWinsOf(match) },
    { team: 'B' as const, color: SKY_400, won: !aWinsOf(match) },
    // El ganador al final, para que su línea quede por encima.
  ].sort((a, b) => Number(a.won) - Number(b.won))
  for (const { team, color } of lines) {
    const points = buildProgressionSeries(match.scoreEvents, team, duration)
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineWidth = 9
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)'
    ctx.shadowBlur = 12
    ctx.shadowOffsetY = 5
    ctx.beginPath()
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(mapX(p.t), mapY(p.v)) : ctx.lineTo(mapX(p.t), mapY(p.v))))
    ctx.stroke()
    const last = points[points.length - 1]
    ctx.beginPath()
    ctx.arc(mapX(last.t), mapY(last.v), 13, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.restore()
  }
}
