import { useEffect, useState } from 'react'
import type { Podium } from '../lib/podiums'

// Las temporadas cerradas casi no cambian: alcanza con pedirlas una vez por
// persona que mira (el servidor responde según su grupo).
const cache = new Map<string, Podium[]>()

// null mientras carga o si falló: el perfil se ve igual, sin esa parte.
export function usePodiums(viewerId: string): Podium[] | null {
  const [loaded, setLoaded] = useState<{ viewerId: string; podiums: Podium[] } | null>(null)
  const cached = cache.get(viewerId)

  useEffect(() => {
    if (cache.has(viewerId)) return
    let alive = true
    fetch(`/api/leaderboard?podiums=1&userId=${viewerId}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<Podium[]>
      })
      .then((podiums) => {
        if (!Array.isArray(podiums)) return
        cache.set(viewerId, podiums)
        if (alive) setLoaded({ viewerId, podiums })
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [viewerId])

  return cached ?? (loaded?.viewerId === viewerId ? loaded.podiums : null)
}
