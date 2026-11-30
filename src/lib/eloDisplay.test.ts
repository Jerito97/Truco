import { describe, expect, it } from 'vitest'
import { averageEloBefore, buildEloPlayerDeltas } from './eloDisplay'
import type { MatchEloRow } from '../types'

const elo: MatchEloRow[] = [
  { user_id: 'a', elo_before: 1000, elo_team_delta: 16, elo_pica_delta: 8, elo_after: 1024 },
  { user_id: 'b', elo_before: 1010, elo_team_delta: 16, elo_pica_delta: 0, elo_after: 1026 },
  { user_id: 'c', elo_before: 1000, elo_team_delta: -16, elo_pica_delta: -8, elo_after: 976 },
  { user_id: 'd', elo_before: 990, elo_team_delta: -16, elo_pica_delta: 0, elo_after: 974 },
]

describe('buildEloPlayerDeltas', () => {
  it('junta cada fila con su nombre y equipo, en orden', () => {
    const rows = buildEloPlayerDeltas(['a', 'b'], ['Ana', 'Beto'], ['c', 'd'], ['Cami', 'Dani'], elo)
    expect(rows).toEqual([
      { userId: 'a', name: 'Ana', team: 'A', eloBefore: 1000, eloTeamDelta: 16, eloPicaDelta: 8, eloTotalDelta: 24, eloAfter: 1024 },
      { userId: 'b', name: 'Beto', team: 'A', eloBefore: 1010, eloTeamDelta: 16, eloPicaDelta: 0, eloTotalDelta: 16, eloAfter: 1026 },
      { userId: 'c', name: 'Cami', team: 'B', eloBefore: 1000, eloTeamDelta: -16, eloPicaDelta: -8, eloTotalDelta: -24, eloAfter: 976 },
      { userId: 'd', name: 'Dani', team: 'B', eloBefore: 990, eloTeamDelta: -16, eloPicaDelta: 0, eloTotalDelta: -16, eloAfter: 974 },
    ])
  })

  it('un jugador sin fila de Elo (partido viejo) no aparece', () => {
    const rows = buildEloPlayerDeltas(['a', 'x'], ['Ana', 'Equis'], ['c'], ['Cami'], elo)
    expect(rows.map((r) => r.userId)).toEqual(['a', 'c'])
  })

  it('sin ninguna fila de Elo, devuelve una lista vacía', () => {
    expect(buildEloPlayerDeltas(['x'], ['Equis'], ['y'], ['Ye'], [])).toEqual([])
  })
})

describe('averageEloBefore', () => {
  it('promedia el elo_before de un equipo', () => {
    const rows = buildEloPlayerDeltas(['a', 'b'], ['Ana', 'Beto'], ['c', 'd'], ['Cami', 'Dani'], elo)
    expect(averageEloBefore(rows, 'A')).toBe(1005) // (1000+1010)/2
    expect(averageEloBefore(rows, 'B')).toBe(995) // (1000+990)/2
  })

  it('sin filas de ese equipo, devuelve null', () => {
    expect(averageEloBefore([], 'A')).toBeNull()
  })
})
