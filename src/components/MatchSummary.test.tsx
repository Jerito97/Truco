import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ActiveMatch } from '../types'
import { MatchSummary } from './MatchSummary'

afterEach(() => {
  cleanup()
})

function finished(overrides: Partial<ActiveMatch> = {}): ActiveMatch {
  return {
    id: 'm1',
    teamAName: 'Nosotros',
    teamBName: 'Ellos',
    teamAPlayerIds: ['a', 'b'],
    teamBPlayerIds: ['c', 'd'],
    teamAPlayerNames: ['Ana', 'Beto'],
    teamBPlayerNames: ['Cami', 'Inés'],
    pairings: [],
    scoreA: 21,
    scoreB: 30,
    status: 'finished',
    inPicaPica: false,
    picaPicaDuels: [],
    picaPicaRounds: 0,
    picaPicaTotalA: 0,
    picaPicaTotalB: 0,
    picaPicaRoundsHistory: [],
    startedAt: '2026-12-17T21:00:00Z',
    finishedAt: '2026-12-17T21:30:00Z',
    scoreEvents: [
      { team: 'A', delta: 1, atSeconds: 10 },
      { team: 'B', delta: 1, atSeconds: 20 },
    ],
    ...overrides,
  } as ActiveMatch
}

function renderSummary(match: ActiveMatch) {
  const handlers = { onRematch: vi.fn(), onNewMatch: vi.fn(), onBackToTournament: vi.fn() }
  render(<MatchSummary match={match} isSyncPending={false} elo={null} {...handlers} />)
  return handlers
}

describe('MatchSummary', () => {
  it('dice quiénes ganaron y quiénes jugaron en cada equipo', () => {
    renderSummary(finished())
    expect(screen.getByRole('heading', { name: '¡Ganaron Cami e Inés!' })).toBeInTheDocument()
    expect(screen.getByText('Ana y Beto')).toBeInTheDocument()
    expect(screen.getByText('Cami e Inés')).toBeInTheDocument()
  })

  it('en un 1 contra 1 no repite el nombre debajo del equipo', () => {
    renderSummary(
      finished({ teamAName: 'Ana', teamBName: 'Cami', teamAPlayerNames: ['Ana'], teamBPlayerNames: ['Cami'], scoreEvents: [] }),
    )
    expect(screen.getByRole('heading', { name: '¡Ganó Cami!' })).toBeInTheDocument()
    expect(screen.getAllByText('Cami')).toHaveLength(1)
  })

  it('Revancha y armar otro partido van antes del gráfico', () => {
    const { onRematch, onNewMatch } = renderSummary(finished())
    const rematch = screen.getByRole('button', { name: 'Revancha' })
    const chart = screen.getByRole('heading', { name: 'Progresión' })
    expect(rematch.compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(rematch)
    fireEvent.click(screen.getByRole('button', { name: 'Armar otro partido' }))
    expect(onRematch).toHaveBeenCalledOnce()
    expect(onNewMatch).toHaveBeenCalledOnce()
  })

  it('en un torneo ofrece volver al torneo en vez de la revancha', () => {
    const { onBackToTournament } = renderSummary(
      finished({ tournamentContext: { tournamentId: 't1' } as ActiveMatch['tournamentContext'] }),
    )
    expect(screen.queryByRole('button', { name: 'Revancha' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Volver al torneo' }))
    expect(onBackToTournament).toHaveBeenCalledWith('t1')
  })
})
