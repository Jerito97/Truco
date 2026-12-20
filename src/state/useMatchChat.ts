import { useCallback, useEffect, useState } from 'react'
import type { MatchMessage } from '../types'

const POLL_MS = 4000

// Mensajes de un partido en vivo puntual: solo se usa mientras la ventanita
// de chat está abierta (el numerito de "no leídos" de fondo ya lo cubre
// message_count en useLiveMatches, mucho más liviano que traer los mensajes
// enteros en cada sondeo de la lista de partidos en vivo).
export function useMatchChat(matchId: string, userId: string) {
  const [messages, setMessages] = useState<MatchMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const fetchOnce = (isFirst: boolean) => {
      fetch(`/api/matches?matchMessages=1&matchId=${encodeURIComponent(matchId)}&userId=${userId}`)
        .then((r) => {
          if (!r.ok) throw new Error()
          return r.json() as Promise<MatchMessage[]>
        })
        .then((rows) => {
          if (!cancelled) setMessages(rows)
        })
        .catch(() => {
          // Un sondeo fallido no borra lo que ya se había mostrado.
        })
        .finally(() => {
          if (isFirst && !cancelled) setLoading(false)
        })
    }
    fetchOnce(true)
    const interval = window.setInterval(() => fetchOnce(false), POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [matchId, userId])

  const send = useCallback(
    async (content: string) => {
      const trimmed = content.trim()
      if (!trimmed || sending) return
      setSending(true)
      setError(null)
      try {
        const res = await fetch('/api/matches', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resource: 'match_message', matchId, userId, content: trimmed }),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => null)
          setError(data?.error ?? 'No se pudo mandar el mensaje.')
          return
        }
        const row = (await res.json()) as MatchMessage
        setMessages((prev) => [...prev, row])
      } catch {
        setError('No se pudo conectar. Revisá la conexión.')
      } finally {
        setSending(false)
      }
    },
    [matchId, userId, sending],
  )

  return { messages, loading, sending, error, send }
}
