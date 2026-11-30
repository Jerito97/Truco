import { useCallback, useEffect, useRef, useState } from 'react'
import type { MatchEloRow } from '../types'

const STORAGE_KEY = 'la-mesa-pending-syncs-v1'

interface PendingMatchSync {
  localId: string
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

// Partidos terminados sin señal no se pierden: quedan en esta cola
// (persistida en localStorage, separada del partido activo) y se suben
// solos cuando el navegador avisa que volvió la conexión, sin depender de
// que el usuario se quede mirando esa pantalla hasta que termine de subir.
export function useSyncQueue() {
  const [queue, setQueue] = useState<PendingMatchSync[]>(() => loadQueue())
  const queueRef = useRef(queue)
  queueRef.current = queue
  const flushingRef = useRef(false)
  // El Elo que devuelve el servidor al guardar cada partido, para mostrarlo
  // ya en MatchSummary sin esperar a que se entre al historial. No se
  // persiste (si se recarga la página antes de que el partido sincronice,
  // se pierde esta vista previa, pero el Elo en sí ya quedó guardado del
  // otro lado y se va a ver en el historial).
  const [eloByLocalId, setEloByLocalId] = useState<Record<string, MatchEloRow[]>>({})

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue))
  }, [queue])

  const flush = useCallback(async () => {
    if (flushingRef.current) return
    flushingRef.current = true
    try {
      for (const item of queueRef.current) {
        try {
          // El clientId identifica el partido para que el servidor no lo
          // duplique si se reintenta: los ítems encolados por una versión
          // vieja de la app (antes de que el payload lo incluyera) no lo
          // tienen, así que lo completamos acá con el localId, que siempre
          // fue el mismo valor.
          const payload = { clientId: item.localId, ...item.payload }
          const res = await fetch('/api/matches', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
          if (res.ok) {
            const data = await res.json().catch(() => null)
            if (Array.isArray(data?.elo)) {
              setEloByLocalId((m) => ({ ...m, [item.localId]: data.elo }))
            }
            setQueue((q) => q.filter((x) => x.localId !== item.localId))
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
    window.addEventListener('online', flush)
    return () => window.removeEventListener('online', flush)
  }, [flush])

  const enqueue = useCallback(
    (localId: string, payload: Record<string, unknown>) => {
      if (queueRef.current.some((x) => x.localId === localId)) return
      // Actualizamos la ref al toque (no esperamos al próximo render) para
      // que el flush que dispara acá abajo ya vea este ítem nuevo.
      const next = [...queueRef.current, { localId, payload }]
      queueRef.current = next
      setQueue(next)
      flush()
    },
    [flush],
  )

  return { pendingIds: queue.map((q) => q.localId), enqueue, eloByLocalId }
}
