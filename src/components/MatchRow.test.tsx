import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { FinishedMatch } from '../types'
import { MatchRow } from './MatchRow'

afterEach(() => {
  cleanup()
})

function match(scoreA: number, scoreB: number): FinishedMatch {
  return {
    id: 'm1',
    played_at: '2026-12-17T21:00:00',
    team_a_name: 'Nosotros',
    team_b_name: 'Ellos',
    team_a_player_ids: ['a'],
    team_b_player_ids: ['b'],
    team_a_player_names: ['Ana'],
    team_b_player_names: ['Beto'],
    score_a: scoreA,
    score_b: scoreB,
    winner: scoreA >= scoreB ? 'A' : 'B',
    pica_pica_played: false,
    pica_pica_total_a: 0,
    pica_pica_total_b: 0,
    pica_pica_rounds: [],
    duration_seconds: null,
    score_events: [],
    elo: [],
  }
}

describe('MatchRow', () => {
  it.each([
    { scoreA: 30, scoreB: 11, expected: 'Ana30Beto11' },
    { scoreA: 11, scoreB: 30, expected: 'Beto30Ana11' },
  ])('ganador arriba con su propio puntaje ($scoreA - $scoreB)', ({ scoreA, scoreB, expected }) => {
    render(<MatchRow match={match(scoreA, scoreB)} onSelect={vi.fn()} />)
    expect(screen.getByRole('button')).toHaveTextContent(expected)
  })
})
