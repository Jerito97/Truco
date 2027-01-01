import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { computeFunFacts, type SeasonMatchRow } from '../../api/_lib/season'
import { FunFactsScreen } from './FunFactsScreen'

const USERS = [
  { id: 'a', name: 'Ana' },
  { id: 'b', name: 'Beto' },
]

function show(durations: (number | null)[]) {
  const matches: SeasonMatchRow[] = durations.map((durationSeconds, i) => ({
    id: `m${i}`,
    playedAt: '2026-12-01T22:00:00Z',
    teamAPlayerIds: ['a'],
    teamBPlayerIds: ['b'],
    teamAPlayerNames: ['Ana'],
    teamBPlayerNames: ['Beto'],
    winner: 'A',
    scoreA: 30,
    scoreB: 20,
    picaPicaRounds: [],
    durationSeconds,
  }))
  const body = { funFacts: computeFunFacts(matches, [], USERS) }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 })))
  render(<FunFactsScreen year={2026} currentUser={{ id: 'a', name: 'Ana', created_at: '' }} onBack={() => {}} />)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('FunFactsScreen: tiempo total del grupo', () => {
  it('con partidos sin duración es aproximado', async () => {
    show([3600, null, null, null, null])
    expect(await screen.findByText('unas 6 horas')).toBeInTheDocument()
  })

  it('con todas las duraciones es exacto', async () => {
    show([3600, 1830])
    expect(await screen.findByText('1:30:30')).toBeInTheDocument()
  })
})
