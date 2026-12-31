import { randomBytes } from 'node:crypto'

// Clave del link de solo lectura de cada grupo (groups.widget_key), para
// mostrar los últimos partidos en un widget del celular. Quien la tiene puede
// leer SOLO lo que arma toWidgetMatch: no identifica a nadie ni sirve para
// ninguna otra consulta ni para escribir.
export const WIDGET_KEY_RE = /^[0-9a-f]{32}$/
export const WIDGET_MATCH_LIMIT = 20

export function generateWidgetKey(): string {
  return randomBytes(16).toString('hex')
}

export interface WidgetMatchRow {
  played_at: string | Date
  team_a_player_names: string[]
  team_b_player_names: string[]
  score_a: number
  score_b: number
  winner: 'A' | 'B'
}

// Campo por campo a propósito: si mañana se suma una columna a matches, no se
// filtra sola por este link. Sin ids, porque el id de un usuario alcanza para
// actuar como él en el resto de la app.
export function toWidgetMatch(m: WidgetMatchRow) {
  const a = { players: m.team_a_player_names, score: m.score_a }
  const b = { players: m.team_b_player_names, score: m.score_b }
  const [winner, loser] = m.winner === 'A' ? [a, b] : [b, a]
  return { playedAt: new Date(m.played_at).toISOString(), winner, loser }
}
