import { useCallback, useEffect, useRef, useState } from 'react'
import type { MatchEloRow } from '../types'

const STORAGE_KEY = 'la-mesa-pending-syncs-v1'

interface PendingMatchSync {
  localId: string
  // Falta en lo que haya dejado encolado una versión vieja de la app.
  finishedAt?: string
  payload: Record<string, unknown>
}

function loadQueue(): PendingMatchSync[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

// Cada cuánto se reintenta lo pendiente con la app abierta: el aviso de
// "online" del navegador no llega si la señal es mala pero nunca se cortó.
const RETRY_MS = 30_000

function secondsSince(iso: string | undefined): number | undefined {
  const t = iso ? new Date(iso).getTime() : NaN
  return Number.isNaN(t) ? undefined : Math.max(0, Math.round((Date.now() - t) / 1000))
}

// Partidos terminados sin señal no se pierden: quedan en esta cola
// (persistida en localStorage, separada del partido activo) y se suben
// solos cuando el navegador avisa que volvió la conexión, sin depender de
// que el usuario se quede mirando esa pantalla hasta que termine de subir.
export function useSyncQueue() {
  const [queue, setQueue] = useState<PendingMatchSync[]>(() => loadQueue())
  const queueRef = useRef(queue)
  queueRef.current = queue
  const flushingRef = useRef(false)
  // Los partidos que el servidor confirmó en esta sesión, con el Elo que
  // devolvió (null si no lo pudo calcular), para mostrarlo ya en MatchSummary
  // sin esperar a que se entre al historial.
  const [savedByLocalId, setSavedByLocalId] = useState<Record<string, { elo: MatchEloRow[] | null }>>({})

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue))
  }, [queue])

  const flush = useCallback(async () => {
    if (flushingRef.current) return
    flushingRef.current = true
    try {
      // De a uno y volviendo a mirar la cola cada vez (no una copia del
      // principio): un partido encolado mientras se sube otro también entra.
      const attempted = new Set<string>()
      for (;;) {
        const item = queueRef.current.find((x) => !attempted.has(x.localId))
        if (!item) return
        attempted.add(item.localId)
        try {
          // El clientId identifica el partido para que el servidor no lo
          // duplique si se reintenta: los ítems encolados por una versión
          // vieja de la app (antes de que el payload lo incluyera) no lo
          // tienen, así que lo completamos acá con el localId, que siempre
          // fue el mismo valor.
          const payload = {
            clientId: item.localId,
            finishedSecondsAgo: secondsSince(item.finishedAt),
            ...item.payload,
          }
          const res = await fetch('/api/matches', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
          if (res.ok) {
            const data = await res.json().catch(() => null)
            const elo = Array.isArray(data?.elo) && data.elo.length > 0 ? data.elo : null
            setSavedByLocalId((m) => ({ ...m, [item.localId]: { elo } }))
            queueRef.current = queueRef.current.filter((x) => x.localId !== item.localId)
            setQueue(queueRef.current)
          }
        } catch {
          return // sin conexión: cortamos acá, el resto de la cola espera al próximo intento
        }
      }
    } finally {
      flushingRef.current = false
    }
  }, [])

  useEffect(() => {
    flush()
    const flushIfVisible = () => {
      if (document.visibilityState === 'visible') flush()
    }
    window.addEventListener('online', flush)
    document.addEventListener('visibilitychange', flushIfVisible)
    return () => {
      window.removeEventListener('online', flush)
      document.removeEventListener('visibilitychange', flushIfVisible)
    }
  }, [flush])

  const hasPending = queue.length > 0
  useEffect(() => {
    if (!hasPending) return
    const interval = window.setInterval(flush, RETRY_MS)
    return () => window.clearInterval(interval)
  }, [hasPending, flush])

  const enqueue = useCallback(
    (localId: string, payload: Record<string, unknown>, finishedAt?: string) => {
      if (queueRef.current.some((x) => x.localId === localId)) return
      // Actualizamos la ref al toque (no esperamos al próximo render) para
      // que el flush que dispara acá abajo ya vea este ítem nuevo.
      const next = [...queueRef.current, { localId, finishedAt, payload }]
      queueRef.current = next
      setQueue(next)
      flush()
    },
    [flush],
  )

  return { pendingIds: queue.map((q) => q.localId), enqueue, savedByLocalId }
}
