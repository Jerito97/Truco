import { useEffect, useState } from 'react'
import type { Tier } from '../../api/_lib/tier'
import type { User } from '../types'
import { computeTierRanges, type TierRange } from '../lib/tierRanges'
import { TierTag } from './PlayerStats'

// Entre qué Elo y qué Elo está cada tier en este momento, con los mismos datos
// que muestra el Ranking.
export function TierRangesPanel({ currentUser }: { currentUser: User }) {
  const [ranges, setRanges] = useState<TierRange[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(`/api/leaderboard?userId=${currentUser.id}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<{ elo_rating: number; eloTier: Tier | null }[]>
      })
      .then((rows) => {
        if (!cancelled) setRanges(computeTierRanges(rows))
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [currentUser.id])

  if (error) return <p className="text-sm text-center opacity-60 py-6">No se pudo cargar. Probá de nuevo.</p>
  if (!ranges) return <p className="text-sm text-center opacity-60 py-6">Cargando...</p>

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide opacity-50 pl-1 mb-2.5">Rangos Elo</p>
      <div className="panel rounded-2xl px-4 divide-y" style={{ borderColor: 'rgba(203, 170, 106, 0.12)' }}>
        {ranges.map(({ tier, range }) => (
          <div key={tier} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-3">
            <TierTag tier={tier} />
            <span className="font-num font-bold text-center" style={{ color: 'var(--color-paper-50)' }}>
              {!range ? '-' : range.min === range.max ? range.min : `${range.min} a ${range.max}`}
            </span>
            <span className="text-xs opacity-60 min-w-[72px] text-right">
              {!range ? 'Nadie' : range.players === 1 ? '1 jugador' : `${range.players} jugadores`}
            </span>
          </div>
        ))}
      </div>
      <p className="text-xs opacity-60 mt-2.5 px-1">
        Cambian con cada partido, porque el tier depende de cómo está el resto. No cuentan los que están en calibración.
      </p>
    </div>
  )
}
