import type { MatchEloRow } from '../types'

export interface EloPlayerDelta {
  userId: string
  name: string
  team: 'A' | 'B'
  eloBefore: number
  eloTeamDelta: number
  eloPicaDelta: number
  eloTotalDelta: number
  eloAfter: number
}

// Junta las filas crudas de match_elo (solo tienen user_id) con los nombres
// del partido, en el orden en que jugaron. Un jugador sin fila (partido
// guardado antes de que existiera el Elo, o el recálculo todavía no corrió)
// simplemente no aparece, en vez de mostrar un "0" que no es el dato real.
export function buildEloPlayerDeltas(
  teamAPlayerIds: string[],
  teamAPlayerNames: string[],
  teamBPlayerIds: string[],
  teamBPlayerNames: string[],
  elo: MatchEloRow[],
): EloPlayerDelta[] {
  const byId = new Map(elo.map((e) => [e.user_id, e]))

  function teamRows(ids: string[], names: string[], team: 'A' | 'B'): EloPlayerDelta[] {
    return ids.flatMap((id, i) => {
      const e = byId.get(id)
      if (!e) return []
      return [
        {
          userId: id,
          name: names[i],
          team,
          eloBefore: e.elo_before,
          eloTeamDelta: e.elo_team_delta,
          eloPicaDelta: e.elo_pica_delta,
          eloTotalDelta: e.elo_team_delta + e.elo_pica_delta,
          eloAfter: e.elo_after,
        },
      ]
    })
  }

  return [...teamRows(teamAPlayerIds, teamAPlayerNames, 'A'), ...teamRows(teamBPlayerIds, teamBPlayerNames, 'B')]
}

// Promedio de Elo pre-partido de un equipo (lo que de verdad usó el motor
// para calcular el partido general): null si no hay ninguna fila de ese
// equipo (ver buildEloPlayerDeltas).
export function averageEloBefore(deltas: EloPlayerDelta[], team: 'A' | 'B'): number | null {
  const rows = deltas.filter((d) => d.team === team)
  if (rows.length === 0) return null
  return Math.round(rows.reduce((sum, d) => sum + d.eloBefore, 0) / rows.length)
}
