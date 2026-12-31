import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useAppState } from './state/useAppState'
import { useSession } from './state/useSession'
import { useOnlineStatus } from './state/useOnlineStatus'
import { useLiveMatchSync } from './state/useLiveMatchSync'
import { useGroupTutorial } from './state/useGroupTutorial'
import { TabBar, type Tab } from './components/TabBar'
import { PartidoTab } from './components/PartidoTab'
import { HistorialTab } from './components/HistorialTab'
import { ProfileTab } from './components/ProfileTab'
import { MasTab } from './components/MasTab'
import { GroupEntryGate, GroupCreatedStep } from './components/GroupEntryGate'
import { GroupHeaderButton, GroupSwitcherScreen } from './components/GroupSwitcher'
import { GroupOnboarding } from './components/GroupOnboarding'
import { UpdateToast } from './components/UpdateToast'
import { TournamentsListScreen } from './components/TournamentsListScreen'
import { TournamentSetup } from './components/TournamentSetup'
import { TournamentView, type MatchSetupPayload } from './components/TournamentView'
import { KakChat } from './components/KakChat'
import type { Tournament, TournamentContext } from './types'

type TournamentRoute = { screen: 'list' } | { screen: 'setup' } | { screen: 'view'; id: string }

function OfflineBanner() {
  return (
    <div
      className="text-center text-xs font-bold py-1.5 px-4"
      style={{ backgroundColor: 'var(--color-wood-800)', color: 'var(--color-paper-200)' }}
    >
      Sin conexión — podés seguir jugando, se guarda todo apenas vuelva la señal
    </div>
  )
}

function App() {
  const [tab, setTab] = useState<Tab>('inicio')
  const {
    user,
    currentGroup,
    memberships,
    loading,
    migratingLegacy,
    movedIntoGroupId,
    error,
    createGroup,
    lookupInviteCode,
    joinGroup,
    switchGroup,
    leaveCurrentGroup,
    logout,
    unlockAdmin,
    renameSelf,
    updateCurrentGroupInfo,
    refreshAdminStatus,
  } = useSession()
  const state = useAppState(user?.id)
  useLiveMatchSync(state.activeMatch)

  // Al entrar solo a un grupo nuevo, el último partido terminado que quedó en
  // pantalla es del grupo anterior: la revancha saldría con esos jugadores.
  const clearMatch = state.clearMatch
  useEffect(() => {
    if (movedIntoGroupId) clearMatch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movedIntoGroupId])
  const online = useOnlineStatus()
  const [historialRefreshKey, setHistorialRefreshKey] = useState(0)
  const [tournamentRoute, setTournamentRoute] = useState<TournamentRoute | null>(null)
  const [kakOpen, setKakOpen] = useState(false)
  const [switchingGroup, setSwitchingGroup] = useState(false)
  const [justCreatedInvite, setJustCreatedInvite] = useState<{ groupName: string; emoji: string; inviteCode: string } | null>(
    null,
  )
  const { onboarding, startOnboarding, finishOnboarding } = useGroupTutorial(currentGroup?.id ?? null, user?.is_admin ?? false)

  // Si a alguien lo nombraron admin desde otro dispositivo, este refresco (al
  // entrar y cada vez que cambia de grupo) es lo que lo entera: ver
  // refreshAdminStatus en useSession y el detector de useGroupTutorial.
  useEffect(() => {
    refreshAdminStatus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, currentGroup?.id])

  const handleJoinGroup = async (
    code: string,
    pick: { existingUserId: string } | { newUserName: string },
  ): Promise<string | null> => {
    const err = await joinGroup(code, pick)
    if (!err) startOnboarding('member')
    return err
  }

  // Link de WhatsApp con el código precargado (ver GroupEntryGate): al
  // abrirlo, el código ya aparece listo en la pantalla de "Unirme".
  const [joinCodeFromLink] = useState(() => new URLSearchParams(window.location.search).get('join') ?? undefined)

  const wasFinished = useRef(false)
  useEffect(() => {
    const justFinished = state.activeMatch?.status === 'finished'
    if (justFinished && !wasFinished.current) {
      setHistorialRefreshKey((k) => k + 1)
    }
    wasFinished.current = justFinished
  }, [state.activeMatch?.status])

  // Al cambiar de pestaña el scroll de la anterior quedaba como estaba (por
  // ejemplo, bajar en Historial y después entrar a Perfil arrancaba a mitad
  // de página en vez de arriba del todo). useLayoutEffect (no useEffect) para
  // que el reseteo pase ANTES de que el navegador pinte el frame nuevo: si no,
  // se alcanza a ver la pestaña nueva un instante en el scroll viejo y recién
  // ahí salta a 0, y en iOS ese salto programático hace que la TabBar (fixed)
  // se vea "moverse" en vez de quedar quieta.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [tab])

  // Recién abierta como ícono en iOS, a veces el 100dvh que usa toda la app
  // (ver index.css) se calcula al toque contra un alto todavía chico (el real
  // tarda un instante más en asentarse), y la página queda dibujada más baja
  // que la pantalla de verdad: abajo del todo se asoma el fondo nativo negro
  // en vez del marrón de la app, hasta que algo fuerza a iOS a recalcular —
  // un scroll manual lo arregla al toque, pero no hay por qué hacerle
  // esperar eso a quien recién abre la app. Mover el scroll un pixel y
  // devolverlo (en vez de a 0 y quedarse, que no dispara nada por no cambiar
  // de posición) es el único gesto que un script puede hacer sin tocar la
  // pantalla y que alcanza para que haga ese recálculo solo.
  useEffect(() => {
    window.scrollTo(0, 1)
    const t = window.setTimeout(() => window.scrollTo(0, 0), 50)
    return () => window.clearTimeout(t)
  }, [])

  if (!user || !currentGroup) {
    return (
      <>
        <UpdateToast />
        {!online && <OfflineBanner />}
        <GroupEntryGate
          loading={loading}
          error={error}
          migratingLegacy={migratingLegacy}
          initialCode={joinCodeFromLink}
          onCreateGroup={createGroup}
          onLookupCode={lookupInviteCode}
          onJoinGroup={handleJoinGroup}
          onGroupCreated={setJustCreatedInvite}
        />
      </>
    )
  }

  if (justCreatedInvite) {
    return (
      <>
        <UpdateToast />
        {!online && <OfflineBanner />}
        <GroupCreatedStep
          groupName={justCreatedInvite.groupName}
          emoji={justCreatedInvite.emoji}
          inviteCode={justCreatedInvite.inviteCode}
          onDone={() => {
            setJustCreatedInvite(null)
            setSwitchingGroup(false)
            startOnboarding('admin-then-member')
          }}
        />
      </>
    )
  }

  if (onboarding) {
    return (
      <>
        <UpdateToast />
        {!online && <OfflineBanner />}
        <GroupOnboarding
          mode={onboarding}
          groupName={currentGroup.name}
          groupEmoji={currentGroup.emoji}
          onFinish={() => finishOnboarding(currentGroup.id, onboarding)}
        />
      </>
    )
  }

  const playTournamentFixture = (setup: MatchSetupPayload, context: TournamentContext) => {
    state.startMatch({ ...setup, tournamentContext: context })
    setTab('inicio')
    setTournamentRoute(null)
  }

  const backToTournament = (tournamentId: string) => {
    state.clearMatch()
    setTournamentRoute({ screen: 'view', id: tournamentId })
  }

  return (
    <div
      className="min-h-dvh"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: kakOpen ? 0 : 'calc(96px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      <UpdateToast />
      {!online && <OfflineBanner />}
      <main className="max-w-md mx-auto px-4 pt-6">
        {!switchingGroup && !kakOpen && <GroupHeaderButton group={currentGroup} onClick={() => setSwitchingGroup(true)} />}
        {switchingGroup ? (
          <GroupSwitcherScreen
            memberships={memberships}
            currentGroupId={currentGroup.id}
            loading={loading}
            error={error}
            onSwitch={switchGroup}
            onCreateGroup={createGroup}
            onLookupCode={lookupInviteCode}
            onJoinGroup={handleJoinGroup}
            onGroupCreated={setJustCreatedInvite}
            onBack={() => setSwitchingGroup(false)}
          />
        ) : kakOpen ? (
          <KakChat onBack={() => setKakOpen(false)} />
        ) : tournamentRoute ? (
          tournamentRoute.screen === 'list' ? (
            <TournamentsListScreen
              currentUserId={user.id}
              onBack={() => setTournamentRoute(null)}
              onCreateNew={() => setTournamentRoute({ screen: 'setup' })}
              onOpen={(t: Tournament) => setTournamentRoute({ screen: 'view', id: t.id })}
            />
          ) : tournamentRoute.screen === 'setup' ? (
            <TournamentSetup
              currentUser={user}
              onBack={() => setTournamentRoute({ screen: 'list' })}
              onCreated={(t) => setTournamentRoute({ screen: 'view', id: t.id })}
            />
          ) : (
            <TournamentView
              tournamentId={tournamentRoute.id}
              currentUser={user}
              onBack={() => setTournamentRoute({ screen: 'list' })}
              onPlayFixture={playTournamentFixture}
            />
          )
        ) : (
          <>
            {tab === 'inicio' && (
              <PartidoTab
                currentUser={user}
                activeMatch={state.activeMatch}
                isSyncPending={state.isSyncPending}
                eloForActiveMatch={state.eloForActiveMatch}
                onStart={state.startMatch}
                onAdd={state.addPoint}
                onSub={state.subtractPoint}
                onConfirmFinish={state.confirmFinish}
                onBackToScoreboard={state.backToScoreboard}
                onEnterPicaPica={state.enterPicaPica}
                onPicaPicaAdd={state.addPicaPicaPoint}
                onPicaPicaSub={state.subtractPicaPicaPoint}
                onPicaPicaClose={state.closePicaPica}
                onPicaPicaCancel={state.cancelPicaPica}
                onEditLastPicaPica={state.editLastPicaPica}
                onRematch={state.rematch}
                onNewMatch={state.clearMatch}
                onBackToTournament={backToTournament}
                onOpenTournaments={() => setTournamentRoute({ screen: 'list' })}
                onOpenKak={() => setKakOpen(true)}
              />
            )}
            {tab === 'historial' && <HistorialTab user={user} refreshKey={historialRefreshKey} />}
            {tab === 'mas' && (
              <MasTab
                user={user}
                currentGroup={currentGroup}
                onGroupUpdated={updateCurrentGroupInfo}
                onLeaveGroup={leaveCurrentGroup}
                onLogout={logout}
                onUnlockAdmin={unlockAdmin}
                onReplayTutorial={startOnboarding}
                onOpenTournaments={() => setTournamentRoute({ screen: 'list' })}
                onOpenKak={() => setKakOpen(true)}
              />
            )}
            {tab === 'perfil' && <ProfileTab user={user} onRenameSelf={renameSelf} />}
          </>
        )}
      </main>

      {!kakOpen && (
        <TabBar
          active={tab}
          onChange={(t) => {
            setTab(t)
            setTournamentRoute(null)
            setKakOpen(false)
          }}
        />
      )}
    </div>
  )
}

export default App
