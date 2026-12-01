import type { PicaPicaDuelResult, ScoreEvent } from '../types'
import { TARGET_SCORE } from '../types'
import { buildProgressionSeries, buildTimeTicks } from './scoreProgression'
import { formatDuration } from './formatDuration'
import { formatDate } from './formatDate'
import { joinNames } from './joinNames'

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

export const SHARE_VARIANT_INFO: Record<ShareVariant, { title: string; caption: string }> = {
  directo: { title: 'Directo', caption: 'Solo lo esencial: equipos y marcador.' },
  'linea-tiempo': { title: 'Con línea de tiempo', caption: 'El resultado y cómo fue avanzando el partido.' },
}

// "Con línea de tiempo" necesita datos que los partidos guardados antes de
// este campo no tienen (ver ScoreEvent en types.ts): ahí no se ofrece.
export function availableShareVariants(match: Pick<ShareableMatch, 'scoreEvents' | 'durationSeconds'>): ShareVariant[] {
  const hasTimeline =
    match.scoreEvents.length > 0 && typeof match.durationSeconds === 'number' && match.durationSeconds > 0
  return VARIANT_ORDER.filter((v) => v !== 'linea-tiempo' || hasTimeline)
}

// Dibujado a mano en canvas (en vez de renderizar el DOM a imagen) para no
// sumar una librería aparte: son pocos elementos y las fuentes (Georgia,
// system sans) ya son del sistema, así que no hace falta esperar a que
// carguen antes de dibujar texto.
const WOOD_900 = '#241708'
const WOOD_950 = '#1a1108'
const PAPER_50 = '#fdf6e6'
const PAPER_100 = '#f5e8cc'
const EMBER_500 = '#c9a227'
const SKY_500 = '#3987e5'

// Formato historia (9:16, como Instagram/WhatsApp Stories), no cuadrado: es
// lo que la gente realmente comparte hoy.
const WIDTH = 1080
const HEIGHT = 1920

export function generateShareImageBlob(match: ShareableMatch, variant: ShareVariant): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)

  if (variant === 'linea-tiempo') drawLineaTiempo(ctx, match)
  else drawDirecto(ctx, match)

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png')
  })
}

function drawWoodBackground(ctx: CanvasRenderingContext2D) {
  const bgGrad = ctx.createLinearGradient(0, 0, 0, HEIGHT)
  bgGrad.addColorStop(0, WOOD_900)
  bgGrad.addColorStop(1, WOOD_950)
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  // El resplandor va en el mismo fondo (no un rectángulo aparte encima) para
  // que se apague del todo antes de cualquier borde: un recuadro propio con
  // alto fijo corta de golpe en vez de desvanecerse, y se nota como una
  // franja de otro color.
  const glow = ctx.createRadialGradient(WIDTH / 2, 0, 0, WIDTH / 2, 0, WIDTH * 0.95)
  glow.addColorStop(0, 'rgba(201,162,39,0.14)')
  glow.addColorStop(1, 'rgba(201,162,39,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
}

// Achica la fuente hasta que el texto entre en maxWidth (nombres de equipo o
// de jugadores largos no se salen de la imagen), en vez de truncar con "...".
function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startPx: number,
  minPx: number,
  fontSpec: (px: number) => string,
): number {
  let px = startPx
  ctx.font = fontSpec(px)
  while (ctx.measureText(text).width > maxWidth && px > minPx) {
    px -= 1
    ctx.font = fontSpec(px)
  }
  return px
}

function winnerOf(match: ShareableMatch): { aWins: boolean; winnerName: string } {
  const aWins = match.scoreA >= match.scoreB
  return { aWins, winnerName: aWins ? match.teamAName : match.teamBName }
}

// El pie con el resultado total del pica-pica, compartido entre las dos
// variantes: se omite entero si el partido no tuvo pica-pica (1v1/2v2 nunca
// lo tienen). Solo el total y el diferencial de puntos (sin el desglose
// pareja por pareja) para que ocupe un renglón, no un bloque grande. Devuelve
// el y donde quedó el cursor, para poder seguir dibujando después (el
// footer) a partir de ahí.
function drawPicaPicaBlock(ctx: CanvasRenderingContext2D, match: ShareableMatch, startY: number): number {
  if (match.picaPicaDuels.length === 0) return startY
  const totalA = match.picaPicaDuels.reduce((sum, d) => sum + d.scoreA, 0)
  const totalB = match.picaPicaDuels.reduce((sum, d) => sum + d.scoreB, 0)
  const diff = totalA - totalB
  const diffText = diff > 0 ? `+${diff}` : String(diff)

  let y = startY

  ctx.textAlign = 'center'
  ctx.fillStyle = PAPER_100
  ctx.globalAlpha = 0.5
  ctx.font = '700 28px -apple-system, sans-serif'
  ctx.fillText('PICA-PICA', WIDTH / 2, y)
  ctx.globalAlpha = 1
  y += 56

  ctx.fillStyle = PAPER_100
  ctx.globalAlpha = 0.75
  ctx.font = '34px -apple-system, sans-serif'
  ctx.fillText(`${totalA} a ${totalB} · diferencial ${diffText}`, WIDTH / 2, y)
  ctx.globalAlpha = 1
  y += 52
  return y
}

// ---------- Variante 1: Directo ----------

function drawDirecto(ctx: CanvasRenderingContext2D, match: ShareableMatch) {
  drawWoodBackground(ctx)
  const { aWins, winnerName } = winnerOf(match)
  const winnerPlayers = joinNames(aWins ? match.teamAPlayerNames : match.teamBPlayerNames)
  const loserName = aWins ? match.teamBName : match.teamAName
  const loserPlayers = joinNames(aWins ? match.teamBPlayerNames : match.teamAPlayerNames)
  const winnerScore = aWins ? match.scoreA : match.scoreB
  const loserScore = aWins ? match.scoreB : match.scoreA

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'

  ctx.fillStyle = EMBER_500
  ctx.font = '700 32px -apple-system, sans-serif'
  ctx.fillText('OSOBUCO', WIDTH / 2, 130)

  ctx.fillStyle = EMBER_500
  const titleText = `¡Ganó ${winnerName}!`
  fitFont(ctx, titleText, WIDTH - 140, 70, 40, (px) => `700 ${px}px Georgia, serif`)
  ctx.fillText(titleText, WIDTH / 2, 280)

  ctx.strokeStyle = 'rgba(203, 170, 106, 0.3)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(WIDTH / 2 - 70, 335)
  ctx.lineTo(WIDTH / 2 + 70, 335)
  ctx.stroke()

  // Ganador: grande y a toda opacidad.
  ctx.fillStyle = PAPER_100
  ctx.globalAlpha = 0.75
  ctx.font = '600 32px -apple-system, sans-serif'
  ctx.fillText(winnerName.toUpperCase(), WIDTH / 2, 420)
  ctx.globalAlpha = 1

  ctx.fillStyle = PAPER_50
  ctx.font = '700 230px -apple-system, sans-serif'
  ctx.fillText(String(winnerScore), WIDTH / 2, 670)

  ctx.fillStyle = PAPER_100
  ctx.globalAlpha = 0.5
  fitFont(ctx, winnerPlayers, WIDTH - 160, 30, 20, (px) => `${px}px -apple-system, sans-serif`)
  ctx.fillText(winnerPlayers, WIDTH / 2, 720)
  ctx.globalAlpha = 1

  ctx.fillStyle = PAPER_100
  ctx.globalAlpha = 0.3
  ctx.font = '600 28px -apple-system, sans-serif'
  ctx.fillText('VS', WIDTH / 2, 795)
  ctx.globalAlpha = 1

  // Perdedor: más chico y apagado.
  ctx.globalAlpha = 0.55
  ctx.fillStyle = PAPER_100
  ctx.font = '600 26px -apple-system, sans-serif'
  ctx.fillText(loserName.toUpperCase(), WIDTH / 2, 860)

  ctx.fillStyle = PAPER_50
  ctx.font = '700 140px -apple-system, sans-serif'
  ctx.fillText(String(loserScore), WIDTH / 2, 1010)

  ctx.fillStyle = PAPER_100
  fitFont(ctx, loserPlayers, WIDTH - 160, 26, 18, (px) => `${px}px -apple-system, sans-serif`)
  ctx.fillText(loserPlayers, WIDTH / 2, 1050)
  ctx.globalAlpha = 1

  let y = 1130
  if (match.picaPicaDuels.length > 0) {
    ctx.strokeStyle = 'rgba(203, 170, 106, 0.2)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(WIDTH / 2 - 120, y)
    ctx.lineTo(WIDTH / 2 + 120, y)
    ctx.stroke()
    y += 60
    y = drawPicaPicaBlock(ctx, match, y)
  }

  ctx.fillStyle = PAPER_100
  ctx.globalAlpha = 0.4
  ctx.font = '26px -apple-system, sans-serif'
  const footerExtra = match.durationSeconds ? `${formatDuration(match.durationSeconds)} de partido` : `Partido a ${TARGET_SCORE}`
  ctx.fillText(`${formatDate(match.playedAt)} · ${footerExtra}`, WIDTH / 2, HEIGHT - 70)
  ctx.globalAlpha = 1
}

// ---------- Variante 2: Con línea de tiempo ----------

function drawLineaTiempo(ctx: CanvasRenderingContext2D, match: ShareableMatch) {
  drawWoodBackground(ctx)
  const { winnerName } = winnerOf(match)
  const duration = match.durationSeconds ?? 0

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'

  ctx.fillStyle = EMBER_500
  ctx.font = '700 26px -apple-system, sans-serif'
  ctx.fillText('OSOBUCO', WIDTH / 2, 85)

  ctx.fillStyle = EMBER_500
  const resultText = `¡Ganó ${winnerName}! ${match.scoreA} - ${match.scoreB}`
  fitFont(ctx, resultText, WIDTH - 120, 46, 26, (px) => `700 ${px}px Georgia, serif`)
  ctx.fillText(resultText, WIDTH / 2, 145)

  ctx.fillStyle = PAPER_100
  ctx.globalAlpha = 0.65
  const playersText = `${joinNames(match.teamAPlayerNames)} vs ${joinNames(match.teamBPlayerNames)}`
  fitFont(ctx, playersText, WIDTH - 160, 26, 16, (px) => `${px}px -apple-system, sans-serif`)
  ctx.fillText(playersText, WIDTH / 2, 185)
  ctx.globalAlpha = 0.7
  ctx.font = '24px -apple-system, sans-serif'
  ctx.fillText(`${formatDuration(duration)} de partido`, WIDTH / 2, 222)
  ctx.globalAlpha = 1

  const chartTop = 260
  const chartBottom = 1300
  drawTimelineChart(ctx, match, duration, 90, chartTop, WIDTH - 90, chartBottom)

  const legendY = 1400
  ctx.textAlign = 'left'
  const namesA = joinNames(match.teamAPlayerNames)
  const namesB = joinNames(match.teamBPlayerNames)
  const gap = 50
  ctx.font = '600 24px -apple-system, sans-serif'
  const wA = ctx.measureText(namesA).width + 34
  const wB = ctx.measureText(namesB).width + 34
  const totalW = wA + gap + wB
  let x = WIDTH / 2 - totalW / 2

  ctx.fillStyle = EMBER_500
  ctx.fillRect(x, legendY - 18, 20, 20)
  ctx.fillStyle = PAPER_100
  ctx.fillText(namesA, x + 30, legendY)
  x += wA + gap

  ctx.fillStyle = SKY_500
  ctx.fillRect(x, legendY - 18, 20, 20)
  ctx.fillStyle = PAPER_100
  ctx.fillText(namesB, x + 30, legendY)

  const afterPicaPica = drawPicaPicaBlock(ctx, match, legendY + 90)

  ctx.textAlign = 'center'
  ctx.fillStyle = PAPER_100
  ctx.globalAlpha = 0.4
  ctx.font = '26px -apple-system, sans-serif'
  ctx.fillText(formatDate(match.playedAt), WIDTH / 2, Math.max(afterPicaPica + 30, HEIGHT - 70))
  ctx.globalAlpha = 1
}

function drawTimelineChart(
  ctx: CanvasRenderingContext2D,
  match: ShareableMatch,
  duration: number,
  padLeft: number,
  top: number,
  right: number,
  bottom: number,
) {
  const plotW = right - padLeft
  const plotH = bottom - top
  const mapX = (t: number) => padLeft + (t / duration) * plotW
  const mapY = (v: number) => top + plotH - (v / TARGET_SCORE) * plotH

  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.font = '20px -apple-system, sans-serif'
  ;[0, 5, 10, 15, 20, 25, 30].forEach((v) => {
    const y = mapY(v)
    ctx.strokeStyle = 'rgba(203, 170, 106, 0.15)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(padLeft, y)
    ctx.lineTo(right, y)
    ctx.stroke()
    ctx.fillStyle = PAPER_100
    ctx.globalAlpha = 0.5
    ctx.fillText(String(v), padLeft - 16, y)
    ctx.globalAlpha = 1
  })

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const xTicks = buildTimeTicks(duration)
  xTicks.forEach((t) => {
    const x = mapX(t)
    ctx.strokeStyle = 'rgba(203, 170, 106, 0.15)'
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x, bottom)
    ctx.stroke()
    ctx.fillStyle = PAPER_100
    ctx.globalAlpha = 0.5
    ctx.textAlign = t === 0 ? 'left' : 'center'
    ctx.fillText(`${Math.round(t / 60)}m`, x, bottom + 36)
    ctx.globalAlpha = 1
  })
  ctx.strokeStyle = 'rgba(245, 232, 204, 0.3)'
  ctx.beginPath()
  ctx.moveTo(mapX(duration), top)
  ctx.lineTo(mapX(duration), bottom)
  ctx.stroke()
  ctx.fillStyle = PAPER_100
  ctx.globalAlpha = 0.75
  ctx.textAlign = 'right'
  ctx.font = '700 20px -apple-system, sans-serif'
  ctx.fillText(formatDuration(duration), right, bottom + 36)
  ctx.globalAlpha = 1

  const pointsA = buildProgressionSeries(match.scoreEvents, 'A', duration)
  const pointsB = buildProgressionSeries(match.scoreEvents, 'B', duration)
  function drawLine(points: { t: number; v: number }[], color: string) {
    ctx.strokeStyle = color
    ctx.lineWidth = 5
    ctx.lineJoin = 'round'
    ctx.beginPath()
    points.forEach((p, i) => {
      const x = mapX(p.t)
      const y = mapY(p.v)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()
  }
  drawLine(pointsA, EMBER_500)
  drawLine(pointsB, SKY_500)
}
