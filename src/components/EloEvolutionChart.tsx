import type { EloEvolutionPoint } from '../lib/eloEvolution'

const VIEW_W = 300
const VIEW_H = 100
const PAD = 10
const PLOT_W = VIEW_W - PAD * 2
const PLOT_H = VIEW_H - PAD * 2

// Sin hover ni eje de tiempo (a diferencia de MatchProgressionChart): acá
// solo importa la forma de la curva a lo largo de los partidos, no un
// momento puntual. Un punto por partido, separados parejo en X.
export function EloEvolutionChart({ points }: { points: EloEvolutionPoint[] }) {
  if (points.length < 2) return null

  const values = points.map((p) => p.eloAfter)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1

  const mapX = (i: number) => PAD + (i / (points.length - 1)) * PLOT_W
  const mapY = (v: number) => PAD + PLOT_H - ((v - min) / span) * PLOT_H

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(p.eloAfter).toFixed(1)}`).join(' ')

  return (
    <div className="rounded-2xl border p-4" style={{ borderColor: 'rgba(203, 170, 106, 0.25)' }}>
      <h3 className="font-poster text-lg mb-2 text-center" style={{ color: 'var(--color-ember-500)' }}>
        Evolución del Elo
      </h3>
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="w-full h-auto block">
        <line x1={PAD} x2={VIEW_W - PAD} y1={mapY(1000)} y2={mapY(1000)} stroke="rgba(203, 170, 106, 0.2)" strokeDasharray="2 2" />
        <path d={path} fill="none" stroke="var(--color-ember-500)" strokeWidth={2} strokeLinejoin="round" />
      </svg>
      <div className="flex justify-between text-[10.5px] opacity-50 mt-1">
        <span>{points[0].eloAfter}</span>
        <span>{points[points.length - 1].eloAfter}</span>
      </div>
    </div>
  )
}
