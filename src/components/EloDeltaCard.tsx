import type { EloPlayerDelta } from '../lib/eloDisplay'

const WON_COLOR = 'var(--color-ember-500)'
const LOST_COLOR = '#d9695f'

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}

// Misma tarjeta tanto en el resumen al cerrar un partido (MatchSummary) como
// en el detalle de uno ya guardado (MatchDetailScreen): recibe los deltas ya
// calculados (ver src/lib/eloDisplay.ts), nunca el match crudo.
export function EloDeltaCard({
  deltas,
  teamAName,
  teamBName,
  avgBeforeA,
  avgBeforeB,
}: {
  deltas: EloPlayerDelta[]
  teamAName: string
  teamBName: string
  avgBeforeA: number | null
  avgBeforeB: number | null
}) {
  if (deltas.length === 0) return null

  return (
    <div className="rounded-2xl p-4 border" style={{ borderColor: 'rgba(203, 170, 106, 0.25)' }}>
      <h3 className="font-poster text-lg mb-1 text-center" style={{ color: 'var(--color-ember-500)' }}>
        Elo
      </h3>
      {avgBeforeA != null && avgBeforeB != null && (
        <p className="text-center text-xs opacity-60 mb-3">
          {teamAName} {avgBeforeA} Elo promedio · {teamBName} {avgBeforeB} Elo promedio
        </p>
      )}
      <div className="space-y-2">
        {deltas.map((d) => (
          <div
            key={d.userId}
            className="flex items-center gap-2 text-sm rounded-xl px-3 py-2"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.15)' }}
          >
            <div className="flex-1 min-w-0">
              <div className="truncate font-bold" style={{ color: 'var(--color-paper-100)' }}>
                {d.name}
              </div>
              <div className="font-num text-xs opacity-60">
                {d.eloBefore} → {d.eloAfter}
                {(d.picaPicaPlayed || d.eloPicaDelta !== 0) &&
                  ` · equipo ${signed(d.eloTeamDelta)}, pica-pica ${signed(d.eloPicaDelta)}`}
              </div>
            </div>
            <span
              className="font-num font-bold shrink-0"
              style={{ color: d.eloTotalDelta >= 0 ? WON_COLOR : LOST_COLOR }}
            >
              {signed(d.eloTotalDelta)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
