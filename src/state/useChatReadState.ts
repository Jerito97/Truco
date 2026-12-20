import { useCallback, useEffect, useState } from 'react'

const STORAGE_KEY = 'la-mesa-chat-read-v1'

function loadSeen(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

// Cuántos mensajes de cada partido en vivo ya se vieron, para calcular el
// numerito de "no leídos" de los botones de chat sin depender de nada del
// servidor aparte del total que ya trae useLiveMatches (message_count): no
// hace falta guardar los mensajes en sí, alcanza con el conteo.
export function useChatReadState() {
  const [seen, setSeen] = useState<Record<string, number>>(() => loadSeen())

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seen))
    } catch {
      // Sin localStorage (modo privado, etc.) el numerito de no leídos
      // simplemente no persiste entre recargas: no es crítico.
    }
  }, [seen])

  const unreadFor = useCallback(
    (matchId: string, totalCount: number) => Math.max(0, totalCount - (seen[matchId] ?? 0)),
    [seen],
  )

  const markRead = useCallback((matchId: string, totalCount: number) => {
    setSeen((prev) => (prev[matchId] === totalCount ? prev : { ...prev, [matchId]: totalCount }))
  }, [])

  // Poda las entradas de partidos que ya dejaron de estar en vivo: si no,
  // esto crecería para siempre mientras se use la app.
  const prune = useCallback((liveMatchIds: string[]) => {
    const idSet = new Set(liveMatchIds)
    setSeen((prev) => {
      let changed = false
      const next: Record<string, number> = {}
      for (const [id, count] of Object.entries(prev)) {
        if (idSet.has(id)) next[id] = count
        else changed = true
      }
      return changed ? next : prev
    })
  }, [])

  return { unreadFor, markRead, prune }
}
