import type { FinishedMatch } from '../types'
import { seasonYearOf } from '../../api/_lib/seasonYear'
import { joinNames } from './joinNames'

export interface EloEvolutionPoint {
  playedAt: string
  eloAfter: number
  // Para el tooltip del gráfico (ver EloEvolutionChart): quién fue el
  // rival y cómo terminó ESE partido puntual, desde el punto de vista de
  // userId. Opcionales porque no todos los que arman un EloEvolutionPoint
  // los tienen: el resumen de temporada (api/_lib/season.ts) solo manda
  // fecha + Elo, así que el tooltip se arma con lo que haya.
  rivalName?: string
  scoreSelf?: number
  scoreRival?: number
  won?: boolean
}

// El Elo arranca de nuevo cada 1° de enero: mezclar dos temporadas mostraría un
// salto a 1000 en el medio del gráfico y un pico que ya no vale.
export function currentSeasonMatches(matches: FinishedMatch[], now: Date = new Date()): FinishedMatch[] {
  const year = seasonYearOf(now)
  return matches.filter((m) => seasonYearOf(m.played_at) === year)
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
    if (!row) continue
    const onA = m.team_a_player_ids.includes(userId)
    points.push({
      playedAt: m.played_at,
      eloAfter: row.elo_after,
      rivalName: joinNames(onA ? m.team_b_player_names : m.team_a_player_names),
      scoreSelf: onA ? m.score_a : m.score_b,
      scoreRival: onA ? m.score_b : m.score_a,
      won: (onA && m.winner === 'A') || (!onA && m.winner === 'B'),
    })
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
