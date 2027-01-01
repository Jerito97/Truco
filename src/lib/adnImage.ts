import { GENES, helixColors } from './adn'
import { drawMatchbox } from './adnMatchbox'
import { drawWanted } from './adnWanted'
import type { AdnImageData } from './adnImageData'
import { buildHelix, HELIX_EDGE, HELIX_GOLD, HELIX_SHINE, HELIX_STICK, HELIX_WIDTH } from './helix'
import {
  drawTable,
  drawText,
  EMBER_400,
  fitFont,
  HEIGHT,
  loadAssets,
  MARGIN,
  PAPER_100,
  PAPER_50,
  poster,
  sans,
  WIDTH,
  wrapBalanced,
  type Assets,
} from './shareImage'

// Las tres imágenes para compartir el ADN. Cada una cuenta otra cosa.
export const ADN_IMAGES = [
  { id: 'adn', label: 'ADN', draw: drawDna },
  { id: 'caja', label: 'Caja', draw: drawMatchbox },
  { id: 'busca', label: 'Se busca', draw: drawWanted },
] as const

export type AdnImageId = (typeof ADN_IMAGES)[number]['id']

export async function generateAdnImageBlob(id: AdnImageId, data: AdnImageData): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const assets = await loadAssets()
  ADN_IMAGES.find((i) => i.id === id)?.draw(ctx, assets, data)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
}

// En el mismo formato historia que la del
// resultado: la hélice arriba y abajo quién es y de qué está hecho.
function drawDna(ctx: CanvasRenderingContext2D, assets: Assets, { adn, name }: AdnImageData) {
  drawTable(ctx, assets)

  const width = WIDTH - MARGIN * 2
  const left = (text: string, y: number, font: string, color: string, alpha = 1, shadow = false) =>
    drawText(ctx, text, MARGIN, y, { font, color, align: 'left', alpha, shadow })

  const rows = Math.ceil(adn.mix.length / 2)
  const rowH = 86
  const genesTop = HEIGHT - 170 - rowH * (rows - 1)
  adn.mix.forEach(({ gene, pct }, i) => {
    const x = MARGIN + (i % 2) * (width / 2)
    const y = genesTop + Math.floor(i / 2) * rowH
    const { color, name: label } = GENES[gene]
    drawText(ctx, `${pct}%`, x, y, { font: sans(56, 700), color, align: 'left' })
    drawText(ctx, label, x + 138, y, { font: sans(36, 600), color, align: 'left' })
  })

  const words = GENES[adn.top].title
  ctx.font = poster(168)
  const lines = wrapBalanced(words, width, (s) => ctx.measureText(s).width)
  const lineH = 176
  const titleTop = genesTop - 130 - lineH * (lines.length - 1)
  // La hélice llega hasta donde empieza el texto.
  drawHelix(ctx, helixColors(adn.mix), titleTop - 345)
  lines.forEach((line, i) => left(line, titleTop + lineH * i, fitFont(ctx, line, width, 168, 60, poster), PAPER_50, 1, true))
  left(name, titleTop - 200, fitFont(ctx, name, width, 64, 30, poster), EMBER_400, 1, true)
  left(`ADN de truco  ·  ${adn.played} partidos`, titleTop - 296, sans(36, 500), PAPER_100, 0.8)
  left('Osobuco', HEIGHT - 66, poster(38), EMBER_400, 0.85)
}

function drawHelix(ctx: CanvasRenderingContext2D, colors: string[], height: number) {
  const layer = document.createElement('canvas')
  layer.width = WIDTH
  layer.height = height
  const c = layer.getContext('2d')
  if (!c) return
  const scale = 3.1
  const { sticks, strands } = buildHelix(layer.height / scale)
  c.save()
  c.translate((WIDTH - HELIX_WIDTH * scale) / 2, 0)
  c.scale(scale, scale)

  const bar = (x1: number, x2: number, y: number, w: number, color: string) => {
    c.strokeStyle = color
    c.lineWidth = w
    c.beginPath()
    c.moveTo(x1, y)
    c.lineTo(x2, y)
    c.stroke()
  }
  for (const s of sticks) {
    bar(s.x1, s.x2, s.y, 10, HELIX_EDGE)
    bar(s.x1, s.x2, s.y, 6.5, HELIX_STICK)
    c.beginPath()
    c.ellipse(s.head, s.y, 8.5, 6.6, 0, 0, Math.PI * 2)
    c.fillStyle = colors[s.index % colors.length]
    c.fill()
    c.strokeStyle = HELIX_EDGE
    c.lineWidth = 1.6
    c.stroke()
  }

  const gold = c.createLinearGradient(30, 0, 170, 0)
  HELIX_GOLD.forEach((color, i) => gold.addColorStop(i / 2, color))
  const stroke = (d: string, color: string | CanvasGradient, w: number) => {
    c.strokeStyle = color
    c.lineWidth = w
    c.stroke(new Path2D(d))
  }
  for (const s of strands) stroke(s.path, HELIX_EDGE, 23)
  for (const over of [false, true]) {
    for (const s of strands.filter((x) => x.over === over)) {
      if (over) stroke(s.crossing, HELIX_EDGE, 23)
      stroke(s.path, gold, 19)
      c.save()
      c.translate(-4, 0)
      c.globalAlpha = 0.5
      stroke(s.path, HELIX_SHINE, 2)
      c.restore()
    }
  }
  c.restore()

  // Se pierde en la madera antes de llegar al texto.
  const fade = c.createLinearGradient(0, 0, 0, layer.height)
  fade.addColorStop(0, 'rgba(0,0,0,0.5)')
  fade.addColorStop(0.12, '#000')
  fade.addColorStop(0.75, '#000')
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  c.globalCompositeOperation = 'destination-in'
  c.fillStyle = fade
  c.fillRect(0, 0, layer.width, layer.height)
  ctx.drawImage(layer, 0, 0)
}
