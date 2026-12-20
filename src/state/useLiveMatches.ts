import { useEffect, useState } from 'react'
import type { ScoreEvent } from '../types'

export interface LiveMatch {
  id: string
  team_a_name: string
  team_b_name: string
  team_a_player_names: string[]
  team_b_player_names: string[]
  score_a: number
  score_b: number
  // Vacío en los partidos en vivo que empezaron antes de este campo (no se
  // puede reconstruir después del hecho): ver api/_lib/ensureSchema.ts.
  score_events: ScoreEvent[]
  started_at: string | null
  updated_at: string
  // false/0 en los partidos en vivo que empezaron antes de este campo, igual
  // que score_events arriba.
  pica_pica_played: boolean
  pica_pica_total_a: number
  pica_pica_total_b: number
  // Total de comentarios del chat de este partido (ver match_messages): para
  // el numerito de "no leídos" sin tener que traer los mensajes enteros en
  // cada sondeo — ver useChatReadState.
  message_count: number
}

const POLL_MS = 15000

// Partidos que algún dispositivo del grupo está jugando ahora mismo (ver
// useLiveMatchSync). Sondea en vez de algo más elaborado porque el Inicio es
// la única pantalla que lo necesita y un grupo de amigos no genera tráfico
// como para justificar más que eso.
export function useLiveMatches(userId: string): LiveMatch[] | null {
  const [matches, setMatches] = useState<LiveMatch[] | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = () => {
      fetch(`/api/matches?live=1&userId=${userId}`)
        .then((r) => {
          if (!r.ok) throw new Error()
          return r.json() as Promise<LiveMatch[]>
        })
        .then((rows) => {
          if (!cancelled) setMatches(rows)
        })
        .catch(() => {
          // Un sondeo fallido no debería hacer desaparecer la lista que ya
          // se había mostrado: simplemente se reintenta en el próximo tick.
        })
    }
    load()
    const interval = window.setInterval(load, POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [userId])

  return matches
}
