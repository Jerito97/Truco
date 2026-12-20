import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { ActiveMatch, MatchEloRow, Pairing, User } from '../types'
import { HomeDashboard } from './HomeDashboard'
import { MatchSetup } from './MatchSetup'
import { MatchLive } from './MatchLive'
import { MatchChat } from './MatchChat'
import { PicaPica } from './PicaPica'
import { MatchSummary } from './MatchSummary'
import { useLiveMatches } from '../state/useLiveMatches'
import { useChatReadState } from '../state/useChatReadState'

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
  // Un solo sondeo de partidos en vivo para todo lo que necesita esta pestaña
  // (la lista de "en vivo ahora" de Inicio, y el numerito de chat del propio
  // partido en el Anotador): PartidoTab muestra una sola vista por vez, así
  // que levantarlo acá en vez de en cada vista evita sondear dos veces.
  const liveMatches = useLiveMatches(currentUser.id)
  const [chatMatchId, setChatMatchId] = useState<string | null>(null)
  const { unreadFor, markRead, prune } = useChatReadState()

  useEffect(() => {
    if (liveMatches) prune(liveMatches.map((m) => m.id))
  }, [liveMatches, prune])

  const ownLiveRow = liveMatches?.find((m) => m.id === activeMatch?.id) ?? null
  const unreadOwnChat = ownLiveRow ? unreadFor(ownLiveRow.id, ownLiveRow.message_count) : 0

  let content: ReactNode

  if (!activeMatch) {
    content =
      view === 'setup' ? (
        <MatchSetup currentUser={currentUser} onStart={onStart} onBack={() => setView('dashboard')} />
      ) : (
        <HomeDashboard
          activeMatch={null}
          liveMatches={liveMatches}
          unreadFor={unreadFor}
          onOpenChat={setChatMatchId}
          onNewMatch={() => setView('setup')}
          onResumeMatch={() => setView('setup')}
          onOpenTournaments={onOpenTournaments}
          onOpenKak={onOpenKak}
        />
      )
  } else if (activeMatch.inPicaPica) {
    content = (
      <PicaPica
        match={activeMatch}
        onAdd={onPicaPicaAdd}
        onSub={onPicaPicaSub}
        onClose={onPicaPicaClose}
        onBack={onPicaPicaCancel}
      />
    )
  } else if (activeMatch.status === 'finished') {
    content = (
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
  } else if (view === 'dashboard') {
    content = (
      <HomeDashboard
        activeMatch={activeMatch}
        liveMatches={liveMatches}
        unreadFor={unreadFor}
        onOpenChat={setChatMatchId}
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
  } else {
    content = (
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
        onOpenMatchChat={() => setChatMatchId(activeMatch.id)}
        unreadMatchChat={unreadOwnChat}
      />
    )
  }

  return (
    <>
      {content}
      {chatMatchId && (
        <MatchChat
          matchId={chatMatchId}
          userId={currentUser.id}
          onBack={() => setChatMatchId(null)}
          onMessagesSeen={(count) => markRead(chatMatchId, count)}
        />
      )}
    </>
  )
}
