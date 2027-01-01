import { GENES } from './adn'
import { sealText, type AdnImageData } from './adnImageData'
import { drawTable, drawText, fitFont, HEIGHT, poster, roundedRect, sans, WIDTH, wrapBalanced, type Assets } from './shareImage'

const RED = '#b3261e'
const INK = '#2a130a'
const CREAM = '#fbeccb'
const GOLD = '#f2c14e'

const W = 800
const TRAY = 210
const H = 1470

// Una caja de fósforos apoyada en la mesa, apenas abierta: el título es la
// marca y los porcentajes, la fórmula.
export function drawMatchbox(ctx: CanvasRenderingContext2D, assets: Assets, { adn, name, firsts }: AdnImageData) {
  drawTable(ctx, assets)
  ctx.save()
  ctx.translate(WIDTH / 2, HEIGHT / 2 + 10)
  ctx.rotate(-0.035)
  ctx.translate(-W / 2, -(TRAY + H) / 2)
  drawTray(ctx, assets)
  ctx.translate(0, TRAY)
  drawSleeve(ctx)

  const center = W / 2
  const text = (t: string, y: number, font: string, color: string) => drawText(ctx, t, center, y, { font, color })

  const from = `Fósforos de ${name}`
  text(from, 138, fitFont(ctx, from, W - 190, 56, 28, poster), CREAM)
  drawEmblem(ctx, assets, center, 352)

  ctx.font = poster(132)
  const lines = wrapBalanced(GENES[adn.top].title, W - 130, (s) => ctx.measureText(s).width)
  const lineH = 134
  // El título queda centrado en su lugar, tenga un renglón o dos.
  const first = 690 - ((lines.length - 2) * lineH) / 2 - lineH / 2 + 50
  lines.forEach((line, i) => {
    const font = fitFont(ctx, line, W - 130, 132, 60, poster)
    drawText(ctx, line, center + 5, first + i * lineH + 6, { font, color: 'rgba(60, 5, 0, 0.75)' })
    text(line, first + i * lineH, font, GOLD)
  })

  drawFormula(ctx, adn, 880)
  text('Mantener lejos de los que no saben perder.', H - 204, sans(29, 500), CREAM)
  text('Osobuco', H - 148, poster(38), GOLD)
  const seal = sealText(firsts)
  if (seal) drawSeal(ctx, W - 46, 440, seal)
  ctx.restore()
}

// El cajoncito que asoma, con las cabezas de los fósforos.
function drawTray(ctx: CanvasRenderingContext2D, { matchstick }: Assets) {
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'
  ctx.shadowBlur = 50
  ctx.shadowOffsetY = 20
  ctx.fillStyle = '#c9a877'
  roundedRect(ctx, 22, 0, W - 44, TRAY + 60, 10)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = '#21120a'
  ctx.fillRect(44, 24, W - 88, TRAY + 30)
  if (!matchstick) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(44, 24, W - 88, TRAY + 30)
  ctx.clip()
  // Alturas y giros fijos, para que no queden como soldaditos.
  const count = 13
  for (let i = 0; i < count; i++) {
    const h = 400
    const w = (h * matchstick.width) / matchstick.height
    ctx.save()
    ctx.translate(44 + ((i + 0.5) * (W - 88)) / count, 44 + ((i * 7) % 5) * 7 + h / 2)
    ctx.rotate((((i * 5) % 7) - 3) * 0.008)
    ctx.drawImage(matchstick, -w / 2, -h / 2, w, h)
    ctx.restore()
  }
  const shade = ctx.createLinearGradient(0, TRAY - 70, 0, TRAY + 10)
  shade.addColorStop(0, 'rgba(0, 0, 0, 0)')
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.75)')
  ctx.fillStyle = shade
  ctx.fillRect(44, 24, W - 88, TRAY + 30)
  ctx.restore()
}

function drawSleeve(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)'
  ctx.shadowBlur = 60
  ctx.shadowOffsetY = 30
  const red = ctx.createLinearGradient(0, 0, W, 0)
  red.addColorStop(0, '#8f1a14')
  red.addColorStop(0.08, RED)
  red.addColorStop(0.42, '#cf3a2e')
  red.addColorStop(0.92, RED)
  red.addColorStop(1, '#85160f')
  ctx.fillStyle = red
  roundedRect(ctx, 0, 0, W, H, 14)
  ctx.fill()
  ctx.restore()

  // La lija de abajo, con su grano.
  ctx.fillStyle = '#2b1a12'
  ctx.fillRect(0, H - 78, W, 64)
  ctx.fillStyle = 'rgba(255, 220, 180, 0.16)'
  for (let i = 0; i < 900; i++) ctx.fillRect((i * 97) % W, H - 78 + ((i * 53) % 64), 3, 3)

  ctx.strokeStyle = GOLD
  ctx.lineWidth = 7
  roundedRect(ctx, 30, 30, W - 60, H - 138, 26)
  ctx.stroke()
  ctx.lineWidth = 2.5
  roundedRect(ctx, 46, 46, W - 92, H - 170, 16)
  ctx.stroke()
}

// Dos fósforos cruzados adelante de un sol de rayos.
function drawEmblem(ctx: CanvasRenderingContext2D, { matchstick }: Assets, x: number, y: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = GOLD
  const rays = 28
  for (let i = 0; i < rays; i++) {
    ctx.rotate((Math.PI * 2) / rays)
    ctx.beginPath()
    ctx.moveTo(-5, -118)
    ctx.lineTo(0, -172)
    ctx.lineTo(5, -118)
    ctx.fill()
  }
  ctx.beginPath()
  ctx.arc(0, 0, 122, 0, Math.PI * 2)
  ctx.fillStyle = '#3a120c'
  ctx.fill()
  ctx.strokeStyle = GOLD
  ctx.lineWidth = 9
  ctx.stroke()
  if (matchstick) {
    const h = 250
    const w = (h * matchstick.width) / matchstick.height
    for (const turn of [-0.62, 0.62]) {
      ctx.save()
      ctx.rotate(turn)
      ctx.drawImage(matchstick, -w / 2, -h / 2, w, h)
      ctx.restore()
    }
  }
  ctx.restore()
}

// "Contenido" y "Hecho con", como la etiqueta de un producto.
function drawFormula(ctx: CanvasRenderingContext2D, adn: AdnImageData['adn'], y: number) {
  const x = 84
  const w = W - x * 2
  const genes = adn.mix.slice(0, 3)
  ctx.fillStyle = CREAM
  ctx.fillRect(x, y, w, 128 + genes.length * 62)
  ctx.strokeStyle = INK
  ctx.lineWidth = 5
  ctx.strokeRect(x + 10, y + 10, w - 20, 108 + genes.length * 62)
  const left = (t: string, ty: number, font: string) => drawText(ctx, t, x + 38, ty, { font, color: INK, align: 'left' })
  const right = (t: string, ty: number, font: string, color = INK) => drawText(ctx, t, x + w - 38, ty, { font, color, align: 'right' })
  const contents = `${adn.played} partidos, ${adn.won} ${adn.won === 1 ? 'ganado' : 'ganados'}`
  left('Contenido', y + 67, sans(32, 700))
  right(contents, y + 67, fitFont(ctx, contents, w - 260, 32, 22, (px) => sans(px, 500)))
  ctx.fillStyle = INK
  ctx.fillRect(x + 32, y + 90, w - 64, 8)
  genes.forEach(({ gene, pct }, i) => {
    const ty = y + 146 + i * 62
    left(GENES[gene].name, ty, sans(39, 700))
    right(`${pct}%`, ty, sans(39, 700), RED)
    if (i < genes.length - 1) ctx.fillRect(x + 32, ty + 17, w - 64, 2)
  })
}

// El sello de quien salió primero. Va al costado del sol, donde no hay letras:
// más abajo taparía un título largo.
function drawSeal(ctx: CanvasRenderingContext2D, x: number, y: number, text: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(0.2)
  ctx.shadowColor = 'rgba(40, 0, 0, 0.55)'
  ctx.shadowBlur = 22
  ctx.shadowOffsetY = 9
  ctx.beginPath()
  const points = 24
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 124 : 111
    const a = (i * Math.PI) / points
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fillStyle = GOLD
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.beginPath()
  ctx.arc(0, 0, 97, 0, Math.PI * 2)
  ctx.strokeStyle = INK
  ctx.lineWidth = 3.5
  ctx.stroke()
  drawText(ctx, '1°', 4, 20, { font: poster(94), color: INK })
  drawText(ctx, text, 0, 60, { font: sans(32, 700), color: INK })
  ctx.restore()
}
