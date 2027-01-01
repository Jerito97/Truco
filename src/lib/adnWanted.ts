import { GENES } from './adn'
import { wantedReward, wantedRows, type AdnImageData } from './adnImageData'
import { drawTable, drawText, fitFont, HEIGHT, poster, sans, WIDTH, type Assets } from './shareImage'

const INK = '#35200f'
const RUST = '#9c2c1c'

const X = 74
const Y = 74
const W = WIDTH - X * 2
const H = HEIGHT - Y * 2

// Un cartel de "Se busca" en papel viejo, clavado en la madera.
export function drawWanted(ctx: CanvasRenderingContext2D, assets: Assets, data: AdnImageData) {
  const { adn, name } = data
  drawTable(ctx, assets)
  drawPaper(ctx)
  const center = WIDTH / 2
  const inner = W - 150
  const text = (t: string, y: number, font: string, color = INK) => drawText(ctx, t, center, y, { font, color })

  text('SE BUSCA', Y + 232, fitFont(ctx, 'SE BUSCA', inner, 190, 80, poster))
  rule(ctx, Y + 278)
  drawPortrait(ctx, center, Y + 558)

  text(name, Y + 928, fitFont(ctx, name, inner, 128, 54, poster))
  const alias = `Alias “${GENES[adn.top].title}”`
  text(alias, Y + 1000, fitFont(ctx, alias, inner, 52, 30, (px) => sans(px, 600)), RUST)

  const rows = wantedRows(data)
  const reward = wantedReward(data)
  const top = Y + 1036
  const bottom = Y + H - 330
  const rowH = Math.min(98, (bottom - top) / Math.max(1, rows.length))
  const offset = top + (bottom - top - rowH * rows.length) / 2
  rows.forEach(({ label, value }, i) => {
    const y = offset + rowH * i + rowH * 0.68
    const left = X + 84
    const right = X + W - 84
    const labelFont = sans(38, 500)
    ctx.font = labelFont
    const labelEnd = left + ctx.measureText(label).width
    drawText(ctx, label, left, y, { font: labelFont, color: INK, align: 'left' })
    const font = fitFont(ctx, value, right - labelEnd - 60, 54, 26, poster)
    ctx.font = font
    const valueStart = right - ctx.measureText(value).width
    drawText(ctx, value, right, y, { font, color: INK, align: 'right' })
    ctx.save()
    ctx.strokeStyle = 'rgba(53, 32, 15, 0.5)'
    ctx.lineWidth = 4
    ctx.lineCap = 'round'
    ctx.setLineDash([0.1, 13])
    ctx.beginPath()
    ctx.moveTo(labelEnd + 20, y - 3)
    ctx.lineTo(valueStart - 18, y - 3)
    ctx.stroke()
    ctx.restore()
  })

  rule(ctx, Y + H - 310)
  text('Recompensa', Y + H - 240, sans(40, 600))
  text(reward, Y + H - 130, fitFont(ctx, reward, inner, 108, 50, poster), RUST)
  text('Osobuco', Y + H - 58, poster(34))
}

function rule(ctx: CanvasRenderingContext2D, y: number) {
  ctx.fillStyle = INK
  ctx.fillRect(X + 80, y, W - 160, 7)
  ctx.fillRect(X + 80, y + 14, W - 160, 2.5)
}

// La hoja: borde gastado, manchas y un clavo en cada punta. Todo con cuentas
// fijas, para que salga siempre igual.
function drawPaper(ctx: CanvasRenderingContext2D) {
  const wear = (i: number) => ((i * 37) % 11) + ((i * 17) % 7)
  const step = 26
  ctx.save()
  ctx.beginPath()
  let i = 0
  for (let x = X; x < X + W; x += step) ctx.lineTo(x, Y + wear(i++))
  for (let y = Y; y < Y + H; y += step) ctx.lineTo(X + W - wear(i++), y)
  for (let x = X + W; x > X; x -= step) ctx.lineTo(x, Y + H - wear(i++))
  for (let y = Y + H; y > Y; y -= step) ctx.lineTo(X + wear(i++), y)
  ctx.closePath()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)'
  ctx.shadowBlur = 60
  ctx.shadowOffsetY = 26
  ctx.fillStyle = '#ecd5a4'
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.clip()

  const edge = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 380, WIDTH / 2, HEIGHT / 2, 1080)
  edge.addColorStop(0, 'rgba(255, 244, 214, 0.6)')
  edge.addColorStop(0.55, 'rgba(214, 170, 100, 0.12)')
  edge.addColorStop(1, 'rgba(112, 62, 20, 0.62)')
  ctx.fillStyle = edge
  ctx.fillRect(X, Y, W, H)
  for (const [x, y, r] of [[250, 1480, 210], [860, 380, 180], [900, 1640, 150], [190, 560, 130]]) {
    const stain = ctx.createRadialGradient(x, y, r * 0.2, x, y, r)
    stain.addColorStop(0, 'rgba(140, 84, 30, 0.13)')
    stain.addColorStop(0.5, 'rgba(140, 84, 30, 0.07)')
    stain.addColorStop(1, 'rgba(140, 84, 30, 0)')
    ctx.fillStyle = stain
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // Las marcas de haber estado doblado.
  ctx.fillStyle = 'rgba(90, 50, 15, 0.13)'
  ctx.fillRect(X, HEIGHT / 2, W, 3)
  ctx.fillStyle = 'rgba(255, 250, 230, 0.35)'
  ctx.fillRect(X, HEIGHT / 2 + 3, W, 3)
  ctx.restore()

  for (const [x, y] of [[X + 48, Y + 50], [X + W - 48, Y + 50], [X + 48, Y + H - 50], [X + W - 48, Y + H - 50]]) {
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'
    ctx.shadowBlur = 8
    ctx.shadowOffsetY = 5
    const nail = ctx.createRadialGradient(x - 4, y - 5, 1, x, y, 15)
    nail.addColorStop(0, '#b9a58a')
    nail.addColorStop(1, '#33241a')
    ctx.fillStyle = nail
    ctx.beginPath()
    ctx.arc(x, y, 14, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

// Nadie tiene foto en la app: va una sombra con sombrero.
function drawPortrait(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const w = 440
  const h = 440
  ctx.save()
  ctx.translate(x - w / 2, y - h / 2)
  const back = ctx.createLinearGradient(0, 0, 0, h)
  back.addColorStop(0, '#d9b878')
  back.addColorStop(1, '#b98a4b')
  ctx.fillStyle = back
  ctx.fillRect(0, 0, w, h)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, w, h)
  ctx.clip()
  ctx.fillStyle = INK
  // Hombros, cuello y cara.
  ctx.fill(new Path2D('M30 440C34 352 92 330 168 314L172 270H268L272 314C348 330 406 352 410 440Z'))
  ctx.beginPath()
  ctx.ellipse(220, 212, 68, 88, 0, 0, Math.PI * 2)
  ctx.fill()
  // El pañuelo.
  ctx.fillStyle = RUST
  ctx.fill(new Path2D('M156 300C190 326 250 326 284 300L296 326C262 350 236 352 226 352L246 412L220 392L194 412L214 352C204 352 178 350 144 326Z'))
  // El sombrero, con su cinta.
  ctx.fillStyle = INK
  ctx.fill(new Path2D('M62 168C96 192 344 192 378 168C384 178 372 196 340 204C280 220 160 220 100 204C68 196 56 178 62 168Z'))
  ctx.fill(new Path2D('M138 184C138 120 146 74 172 66C190 60 204 74 220 74C236 74 250 60 268 66C294 74 302 120 302 184Z'))
  ctx.fillStyle = '#c99a4e'
  ctx.fill(new Path2D('M138 158C180 170 260 170 302 158L302 176C260 188 180 188 138 176Z'))
  ctx.restore()
  ctx.strokeStyle = INK
  ctx.lineWidth = 8
  ctx.strokeRect(0, 0, w, h)
  ctx.lineWidth = 2.5
  ctx.strokeRect(-14, -14, w + 28, h + 28)
  ctx.restore()
}
