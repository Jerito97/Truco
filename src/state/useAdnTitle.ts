import { useEffect, useState } from 'react'
import type { AdnTitle } from '../../api/_lib/adnTitles'

type Titles = Record<string, AdnTitle>

// Lo último que se trajo, por persona que mira: se muestra al toque y se pide
// de nuevo igual, porque un título puede cambiar con cada partido.
const cache = new Map<string, Titles>()

// undefined mientras carga; null si no hay (falló, o le faltan partidos).
export function useAdnTitle(viewerId: string, playerId: string): AdnTitle | null | undefined {
  const [loaded, setLoaded] = useState<{ viewerId: string; titles: Titles | null } | null>(null)

  useEffect(() => {
    let alive = true
    fetch(`/api/leaderboard?titles=1&userId=${viewerId}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<Titles>
      })
      .then((titles) => {
        cache.set(viewerId, titles)
        if (alive) setLoaded({ viewerId, titles })
      })
      .catch(() => {
        if (alive) setLoaded({ viewerId, titles: cache.get(viewerId) ?? null })
      })
    return () => {
      alive = false
    }
  }, [viewerId])

  const titles = loaded?.viewerId === viewerId ? loaded.titles : cache.get(viewerId)
  return titles === undefined ? undefined : (titles?.[playerId] ?? null)
}
