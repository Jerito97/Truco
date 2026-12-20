import { useState } from 'react'
import type { ActiveMatch, MatchEloRow, Pairing, User } from '../types'
import { HomeDashboard } from './HomeDashboard'
import { MatchSetup } from './MatchSetup'
import { MatchLive } from './MatchLive'
import { PicaPica } from './PicaPica'
import { MatchSummary } from './MatchSummary'

type View = 'dashboard' | 'setup' | 'anotador'

export function PartidoTab({
  currentUser,
  activeMatch,
  isSyncPending,
  eloForActiveMatch,
  onStart,
  onAdd,
  onSub,
  onConfirmFinish,
  onBackToScoreboard,
  onEnterPicaPica,
  onPicaPicaAdd,
  onPicaPicaSub,
  onPicaPicaClose,
  onPicaPicaCancel,
  onEditLastPicaPica,
  onRematch,
  onNewMatch,
  onBackToTournament,
  onOpenTournaments,
  onOpenKak,
}: {
  currentUser: User
  activeMatch: ActiveMatch | null
  isSyncPending: boolean
  eloForActiveMatch: MatchEloRow[] | null
  onStart: (setup: {
    teamAName: string
    teamBName: string
    teamAPlayerIds: string[]
    teamBPlayerIds: string[]
    teamAPlayerNames: string[]
    teamBPlayerNames: string[]
    pairings: Pairing[]
  }) => void
  onAdd: (team: 'A' | 'B') => void
  onSub: (team: 'A' | 'B') => void
  onConfirmFinish: () => void
  onBackToScoreboard: () => void
  onEnterPicaPica: () => void
  onPicaPicaAdd: (duelIndex: number, team: 'A' | 'B') => void
  onPicaPicaSub: (duelIndex: number, team: 'A' | 'B') => void
  onPicaPicaClose: () => void
  onPicaPicaCancel: () => void
  onEditLastPicaPica: () => void
  onRematch: () => void
  onNewMatch: () => void
  onBackToTournament?: (tournamentId: string) => void
  onOpenTournaments?: () => void
  onOpenKak?: () => void
}) {
  const [view, setView] = useState<View>(
    activeMatch && (activeMatch.status === 'playing' || activeMatch.status === 'confirming') ? 'anotador' : 'dashboard',
  )

  if (!activeMatch) {
    if (view === 'setup') {
      return <MatchSetup currentUser={currentUser} onStart={onStart} onBack={() => setView('dashboard')} />
    }
    return (
      <HomeDashboard
        currentUserId={currentUser.id}
        activeMatch={null}
        onNewMatch={() => setView('setup')}
        onResumeMatch={() => setView('setup')}
        onOpenTournaments={onOpenTournaments}
        onOpenKak={onOpenKak}
      />
    )
  }

  if (activeMatch.inPicaPica) {
    return (
      <PicaPica
        match={activeMatch}
        onAdd={onPicaPicaAdd}
        onSub={onPicaPicaSub}
        onClose={onPicaPicaClose}
        onBack={onPicaPicaCancel}
      />
    )
  }

  if (activeMatch.status === 'finished') {
    return (
      <MatchSummary
        match={activeMatch}
        isSyncPending={isSyncPending}
        elo={eloForActiveMatch}
        onRematch={() => {
          onRematch()
          setView('anotador')
        }}
        onNewMatch={() => {
          onNewMatch()
          setView('dashboard')
        }}
        onBackToTournament={onBackToTournament}
      />
    )
  }

  if (view === 'dashboard') {
    return (
      <HomeDashboard
        currentUserId={currentUser.id}
        activeMatch={activeMatch}
        onNewMatch={() => setView('anotador')}
        onResumeMatch={() => setView('anotador')}
        onDiscardAndNew={() => {
          onNewMatch()
          setView('setup')
        }}
        onOpenTournaments={onOpenTournaments}
        onOpenKak={onOpenKak}
      />
    )
  }

  return (
    <MatchLive
      match={activeMatch}
      onAdd={onAdd}
      onSub={onSub}
      onConfirmFinish={onConfirmFinish}
      onBackToScoreboard={onBackToScoreboard}
      onEnterPicaPica={onEnterPicaPica}
      onEditLastPicaPica={onEditLastPicaPica}
      onBack={() => setView('dashboard')}
      onOpenKak={onOpenKak}
    />
  )
}
