import { describe, expect, it } from 'vitest'
import { averageEloBefore, buildEloPlayerDeltas } from './eloDisplay'
import type { MatchEloRow, PicaPicaRoundResult } from '../types'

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
      { userId: 'a', name: 'Ana', team: 'A', eloBefore: 1000, eloTeamDelta: 16, eloPicaDelta: 8, eloTotalDelta: 24, eloAfter: 1024, picaPicaPlayed: false },
      { userId: 'b', name: 'Beto', team: 'A', eloBefore: 1010, eloTeamDelta: 16, eloPicaDelta: 0, eloTotalDelta: 16, eloAfter: 1026, picaPicaPlayed: false },
      { userId: 'c', name: 'Cami', team: 'B', eloBefore: 1000, eloTeamDelta: -16, eloPicaDelta: -8, eloTotalDelta: -24, eloAfter: 976, picaPicaPlayed: false },
      { userId: 'd', name: 'Dani', team: 'B', eloBefore: 990, eloTeamDelta: -16, eloPicaDelta: 0, eloTotalDelta: -16, eloAfter: 974, picaPicaPlayed: false },
    ])
  })

  it('un jugador sin fila de Elo (partido viejo) no aparece', () => {
    const rows = buildEloPlayerDeltas(['a', 'x'], ['Ana', 'Equis'], ['c'], ['Cami'], elo)
    expect(rows.map((r) => r.userId)).toEqual(['a', 'c'])
  })

  it('sin ninguna fila de Elo, devuelve una lista vacía', () => {
    expect(buildEloPlayerDeltas(['x'], ['Equis'], ['y'], ['Ye'], [])).toEqual([])
  })

  it('un duelo de pica-pica empatado (puntaje real) cuenta como jugado aunque el neto de Elo sea 0', () => {
    const tiedRounds: PicaPicaRoundResult[] = [
      { duels: [{ aId: 'a', bId: 'c', aName: 'Ana', bName: 'Cami', scoreA: 11, scoreB: 11 }] },
    ]
    const rows = buildEloPlayerDeltas(['a', 'b'], ['Ana', 'Beto'], ['c', 'd'], ['Cami', 'Dani'], elo, tiedRounds)
    expect(rows.find((r) => r.userId === 'a')?.picaPicaPlayed).toBe(true)
    expect(rows.find((r) => r.userId === 'c')?.picaPicaPlayed).toBe(true)
  })

  it('un jugador sin duelo de pica-pica no cuenta como jugado', () => {
    const rounds: PicaPicaRoundResult[] = [{ duels: [{ aId: 'a', bId: 'c', aName: 'Ana', bName: 'Cami', scoreA: 9, scoreB: 5 }] }]
    const rows = buildEloPlayerDeltas(['a', 'b'], ['Ana', 'Beto'], ['c', 'd'], ['Cami', 'Dani'], elo, rounds)
    expect(rows.find((r) => r.userId === 'b')?.picaPicaPlayed).toBe(false)
    expect(rows.find((r) => r.userId === 'd')?.picaPicaPlayed).toBe(false)
  })

  it('un duelo 0 a 0 (se entró pero no se cargó nada) no cuenta como jugado', () => {
    const rounds: PicaPicaRoundResult[] = [{ duels: [{ aId: 'a', bId: 'c', aName: 'Ana', bName: 'Cami', scoreA: 0, scoreB: 0 }] }]
    const rows = buildEloPlayerDeltas(['a', 'b'], ['Ana', 'Beto'], ['c', 'd'], ['Cami', 'Dani'], elo, rounds)
    expect(rows.find((r) => r.userId === 'a')?.picaPicaPlayed).toBe(false)
    expect(rows.find((r) => r.userId === 'c')?.picaPicaPlayed).toBe(false)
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
