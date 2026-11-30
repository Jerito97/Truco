import { useRef, useState } from 'react'
import type { EloEvolutionPoint } from '../lib/eloEvolution'
import { formatDate } from '../lib/formatDate'

const VIEW_W = 300
const VIEW_H = 130
const PAD_LEFT = 28
const PAD_RIGHT = 10
const PAD_TOP = 10
const PAD_BOTTOM = 10
const PLOT_W = VIEW_W - PAD_LEFT - PAD_RIGHT
const PLOT_H = VIEW_H - PAD_TOP - PAD_BOTTOM
const LOST_COLOR = '#d9695f'

// Divide [min, max] en marcas "redondas" (múltiplos de una potencia de 10),
// mismo criterio que usan la mayoría de las librerías de gráficos: así el
// eje no muestra números como "1014, 1027, 1040" sino "1000, 1020, 1040".
function niceTicks(min: number, max: number, targetCount: number): number[] {
  if (max <= min) return [min]
  const rawStep = (max - min) / (targetCount - 1)
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const step = Math.ceil(rawStep / magnitude) * magnitude || 1
  const start = Math.floor(min / step) * step
  const ticks: number[] = []
  for (let v = start; v <= max + step * 0.5; v += step) ticks.push(Math.round(v))
  return ticks
}

// Un punto marcado por partido (no solo la línea), grilla con los valores
// de Elo, y arrastre táctil/mouse con tooltip (mismo patrón que ya usa
// MatchProgressionChart para la progresión del marcador en vivo): antes
// solo se veía el primer y el último valor, sin forma de saber cuánto era
// en el medio.
export function EloEvolutionChart({ points }: { points: EloEvolutionPoint[] }) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)

  if (points.length < 2) return null

  const values = points.map((p) => p.eloAfter)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1

  const mapX = (i: number) => PAD_LEFT + (i / (points.length - 1)) * PLOT_W
  const mapY = (v: number) => PAD_TOP + PLOT_H - ((v - min) / span) * PLOT_H

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(p.eloAfter).toFixed(1)}`).join(' ')
  const yTicks = niceTicks(min, max, 4)

  function handlePointer(clientX: number) {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return
    const localX = ((clientX - rect.left) / rect.width) * VIEW_W
    const ratio = (localX - PAD_LEFT) / PLOT_W
    const idx = Math.round(ratio * (points.length - 1))
    setHoverIndex(Math.max(0, Math.min(points.length - 1, idx)))
  }

  const hoverPoint = hoverIndex != null ? points[hoverIndex] : null
  const hoverX = hoverIndex != null ? mapX(hoverIndex) : null

  return (
    <div className="rounded-2xl border p-4" style={{ borderColor: 'rgba(203, 170, 106, 0.25)' }}>
      <h3 className="font-poster text-lg mb-2 text-center" style={{ color: 'var(--color-ember-500)' }}>
        Evolución del Elo
      </h3>
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="w-full h-auto block"
          style={{ touchAction: 'none' }}
          onMouseMove={(e) => handlePointer(e.clientX)}
          onMouseLeave={() => setHoverIndex(null)}
          onTouchStart={(e) => handlePointer(e.touches[0].clientX)}
          onTouchMove={(e) => handlePointer(e.touches[0].clientX)}
          onTouchEnd={() => setHoverIndex(null)}
        >
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={PAD_LEFT} x2={VIEW_W - PAD_RIGHT} y1={mapY(v)} y2={mapY(v)} stroke="rgba(203, 170, 106, 0.15)" />
              <text x={PAD_LEFT - 5} y={mapY(v) + 3} fontSize={7} textAnchor="end" fill="var(--color-paper-100)" opacity={0.5}>
                {v}
              </text>
            </g>
          ))}

          <path d={path} fill="none" stroke="var(--color-ember-500)" strokeWidth={2} strokeLinejoin="round" />
          {points.map((p, i) => (
            <circle
              key={i}
              cx={mapX(i)}
              cy={mapY(p.eloAfter)}
              r={hoverIndex === i ? 3.5 : 2}
              fill="var(--color-ember-500)"
              stroke="var(--color-wood-900)"
              strokeWidth={1}
            />
          ))}

          {hoverX != null && (
            <line x1={hoverX} x2={hoverX} y1={PAD_TOP} y2={PAD_TOP + PLOT_H} stroke="var(--color-paper-100)" strokeOpacity={0.3} strokeDasharray="2 2" />
          )}
        </svg>

        {hoverPoint && hoverX != null && (
          <div
            className="absolute pointer-events-none rounded-lg px-2.5 py-1.5 text-[11px] leading-tight z-10"
            style={{
              backgroundColor: 'var(--color-wood-800)',
              border: '1px solid rgba(203, 170, 106, 0.3)',
              left: `${(hoverX / VIEW_W) * 100}%`,
              top: `${(mapY(hoverPoint.eloAfter) / VIEW_H) * 100}%`,
              transform: `translate(${hoverX > VIEW_W / 2 ? '-100%' : '0%'}, -115%)`,
              whiteSpace: 'nowrap',
            }}
          >
            <div className="font-bold opacity-60 mb-0.5">{formatDate(hoverPoint.playedAt)}</div>
            {hoverPoint.rivalName && (
              <div className="mb-0.5" style={{ color: 'var(--color-paper-100)' }}>
                vs {hoverPoint.rivalName}
              </div>
            )}
            {hoverPoint.won != null && hoverPoint.scoreSelf != null && hoverPoint.scoreRival != null && (
              <div className="mb-0.5" style={{ color: hoverPoint.won ? 'var(--color-ember-500)' : LOST_COLOR }}>
                {hoverPoint.won ? 'Ganaste' : 'Perdiste'} {hoverPoint.scoreSelf}-{hoverPoint.scoreRival}
              </div>
            )}
            <div className="font-num font-bold" style={{ color: 'var(--color-paper-50)' }}>
              {hoverPoint.eloAfter}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
