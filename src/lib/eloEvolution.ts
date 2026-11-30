import type { FinishedMatch } from '../types'

export interface EloEvolutionPoint {
  playedAt: string
  eloAfter: number
}

// matches viene en el mismo orden que devuelve /api/matches (más nuevo
// primero): se da vuelta para que el gráfico quede en orden cronológico.
// Partidos sin fila de Elo para este jugador (guardados antes de que
// existiera, o el recálculo todavía no corrió) se saltean en vez de romper
// la serie con un hueco.
export function buildEloEvolution(matchesDesc: FinishedMatch[], userId: string): EloEvolutionPoint[] {
  const points: EloEvolutionPoint[] = []
  for (const m of matchesDesc) {
    const row = m.elo.find((e) => e.user_id === userId)
    if (row) points.push({ playedAt: m.played_at, eloAfter: row.elo_after })
  }
  points.reverse()
  return points
}

export function currentElo(points: EloEvolutionPoint[]): number | null {
  return points.length > 0 ? points[points.length - 1].eloAfter : null
}

export function peakElo(points: EloEvolutionPoint[]): number | null {
  if (points.length === 0) return null
  return Math.max(...points.map((p) => p.eloAfter))
}
