import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Group, User } from '../types'
import type { OnboardingMode } from '../state/useGroupTutorial'
import { useMatches } from '../state/useMatches'
import {
  CalendarIcon,
  CardsIcon,
  ChartIcon,
  ChevronRightIcon,
  CrownIcon,
  FlameIcon,
  InfoIcon,
  LogoutIcon,
  PeopleIcon,
  ShareIcon,
  ShieldIcon,
  TrophyIcon,
} from './icons'
import { AdminScreen } from './AdminScreen'
import { SuperAdminScreen } from './SuperAdminScreen'
import { InviteCodeScreen } from './InviteCodeScreen'
import { StatsScreen } from './StatsScreen'
import { PicaPicaStatsScreen } from './PicaPicaStatsScreen'
import { RankingScreen, sortRows, type LeaderboardEntry } from './RankingScreen'
import { PlayersScreen } from './PlayersScreen'
import { MyMatchesScreen } from './MyMatchesScreen'
import { SeasonsScreen } from './SeasonsScreen'
import { EloHelpScreen } from './EloHelpScreen'
import { ConfirmDialog } from './Dialog'
import { ScreenHeader } from './ScreenHeader'

const cardStyle = { borderColor: 'rgba(203, 170, 106, 0.25)', backgroundColor: 'rgba(203, 170, 106, 0.04)' }
const iconBoxStyle = { backgroundColor: 'rgba(203, 170, 106, 0.14)' }
const GREEN = '#4caf6a'

function SectionLabel({ children }: { children: string }) {
  return (
    <p className="text-xs font-bold uppercase tracking-wide opacity-50 pl-1">{children}</p>
  )
}

function MenuCard({
  icon,
  label,
  subtitle,
  badge,
  onClick,
}: {
  icon: ReactNode
  label: string
  subtitle: string
  badge?: ReactNode
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 rounded-2xl border p-3.5 text-left"
      style={cardStyle}
    >
      <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={iconBoxStyle}>
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-bold truncate" style={{ color: 'var(--color-paper-50)' }}>
          {label}
        </p>
        <p className="text-xs opacity-60 truncate">{subtitle}</p>
      </div>
      {badge}
      <ChevronRightIcon className="w-4 h-4 opacity-40 shrink-0" style={{ color: 'var(--color-paper-100)' }} />
    </button>
  )
}

function Switch({ on }: { on: boolean }) {
  return (
    <span
      className="w-9 h-5 rounded-full border shrink-0 flex items-center px-0.5"
      style={{
        borderColor: on ? 'var(--color-ember-600)' : 'var(--color-wood-600)',
        backgroundColor: on ? 'rgba(203, 170, 106, 0.25)' : 'transparent',
        justifyContent: on ? 'flex-end' : 'flex-start',
      }}
    >
      <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: on ? 'var(--color-ember-500)' : 'var(--color-paper-200)' }} />
    </span>
  )
}

function AdminUnlock({
  onUnlock,
  onBack,
}: {
  onUnlock: (code: string) => Promise<string | null>
  onBack: () => void
}) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const submit = async () => {
    if (!code.trim() || loading) return
    setLoading(true)
    setError(null)
    const err = await onUnlock(code.trim())
    setLoading(false)
    if (err) setError(err)
  }

  return (
    <div className="screen-fill flex flex-col">
      <ScreenHeader title="Modo administrador" onBack={onBack} />

      <div className="flex-1 flex flex-col justify-center gap-4 min-h-0">
        <p className="text-sm opacity-70 text-center">Ingresá el código de administrador para continuar.</p>

        <input
          type="password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="Código"
          autoFocus
          className="w-full rounded-lg px-3 py-3 border outline-none text-center font-num text-lg"
          style={{ borderColor: 'rgba(203, 170, 106, 0.35)', backgroundColor: 'rgba(0,0,0,0.2)', color: 'var(--color-paper-50)' }}
        />
        {error && (
          <p className="text-sm text-center" style={{ color: '#d9695f' }}>
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={!code.trim() || loading}
          className="w-full py-3 rounded-xl font-poster text-xl tracking-wide border-2 disabled:opacity-40"
          style={{
            borderColor: 'var(--color-ember-600)',
            backgroundColor: 'var(--color-rojo-600)',
            color: 'var(--color-paper-50)',
          }}
        >
          {loading ? 'Verificando...' : 'Desbloquear'}
        </button>
      </div>
    </div>
  )
}

export function MasTab({
  user,
  currentGroup,
  onGroupUpdated,
  onLeaveGroup,
  onLogout,
  onUnlockAdmin,
  onReplayTutorial,
  onOpenTournaments,
  onOpenKak,
}: {
  user: User
  currentGroup: Group
  onGroupUpdated: (patch: Partial<Group>) => void
  onLeaveGroup: () => Promise<string | null>
  onLogout: () => void
  onUnlockAdmin: (code: string) => Promise<string | null>
  onReplayTutorial: (mode: OnboardingMode) => void
  onOpenTournaments?: () => void
  onOpenKak?: () => void
}) {
  const [view, setView] = useState<
    | 'menu'
    | 'unlock'
    | 'admin'
    | 'superAdmin'
    | 'inviteCode'
    | 'stats'
    | 'picaPica'
    | 'ranking'
    | 'players'
    | 'matches'
    | 'seasons'
    | 'eloHelp'
  >('menu')
  const [confirmingLogout, setConfirmingLogout] = useState(false)
  const [confirmingLeave, setConfirmingLeave] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [leaveError, setLeaveError] = useState<string | null>(null)
  const { matches } = useMatches(user.id, 0)

  const [rankPosition, setRankPosition] = useState<number | null>(null)
  const [activeTournaments, setActiveTournaments] = useState<number | null>(null)
  const [playerCount, setPlayerCount] = useState<number | null>(null)

  useEffect(() => {
    fetch(`/api/leaderboard?userId=${user.id}`)
      .then((r) => (r.ok ? (r.json() as Promise<LeaderboardEntry[]>) : Promise.reject()))
      .then((rows) => {
        const idx = sortRows(rows, 'elo').findIndex((r) => r.id === user.id)
        setRankPosition(idx === -1 ? null : idx + 1)
      })
      .catch(() => setRankPosition(null))
  }, [user.id])

  useEffect(() => {
    if (!onOpenTournaments) return
    fetch(`/api/matches?tournaments=1&status=en_curso&userId=${user.id}`)
      .then((r) => (r.ok ? (r.json() as Promise<unknown[]>) : Promise.reject()))
      .then((rows) => setActiveTournaments(rows.length))
      .catch(() => setActiveTournaments(null))
  }, [onOpenTournaments, user.id])

  useEffect(() => {
    fetch(`/api/users/search?userId=${user.id}`)
      .then((r) => (r.ok ? (r.json() as Promise<unknown[]>) : Promise.reject()))
      .then((rows) => setPlayerCount(rows.length))
      .catch(() => setPlayerCount(null))
  }, [user.id])

  if (view === 'unlock') {
    return (
      <AdminUnlock
        onBack={() => setView('menu')}
        onUnlock={async (code) => {
          const err = await onUnlockAdmin(code)
          if (!err) setView('admin')
          return err
        }}
      />
    )
  }

  if (view === 'admin') {
    return (
      <AdminScreen
        currentUser={user}
        currentGroup={currentGroup}
        onGroupUpdated={onGroupUpdated}
        onBack={() => setView('menu')}
        onOpenKak={onOpenKak}
      />
    )
  }

  if (view === 'superAdmin') {
    return <SuperAdminScreen currentUser={user} currentGroup={currentGroup} onBack={() => setView('menu')} />
  }

  if (view === 'inviteCode') {
    return <InviteCodeScreen currentUser={user} currentGroup={currentGroup} onBack={() => setView('menu')} />
  }

  if (view === 'stats') {
    return <StatsScreen user={user} matches={matches} onBack={() => setView('menu')} />
  }

  if (view === 'picaPica') {
    return <PicaPicaStatsScreen user={user} matches={matches} onBack={() => setView('menu')} />
  }

  if (view === 'matches') {
    return <MyMatchesScreen user={user} onBack={() => setView('menu')} />
  }

  if (view === 'ranking') {
    return <RankingScreen currentUser={user} onBack={() => setView('menu')} />
  }

  if (view === 'seasons') {
    return <SeasonsScreen currentUser={user} onBack={() => setView('menu')} />
  }

  if (view === 'eloHelp') {
    return <EloHelpScreen onBack={() => setView('menu')} />
  }

  if (view === 'players') {
    return <PlayersScreen currentUser={user} onBack={() => setView('menu')} />
  }

  return (
    <div className="space-y-6">
      <ScreenHeader title="Más" subtitle="Torneos, ranking y gestión de la cuenta" />

      {user.is_admin && (
        <div
          className="rounded-xl border px-4 py-2.5 flex items-center gap-2"
          style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'rgba(203, 170, 106, 0.1)' }}
        >
          <ShieldIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--color-ember-500)' }} />
          <span className="text-xs font-bold" style={{ color: 'var(--color-ember-500)' }}>
            Modo administrador activado
          </span>
        </div>
      )}

      <div className="space-y-2.5">
        <SectionLabel>Tu juego</SectionLabel>
        <MenuCard
          icon={<CardsIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="Mis partidos"
          subtitle="Repasá todo lo que jugaste"
          onClick={() => setView('matches')}
        />
        <MenuCard
          icon={<ChartIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="Estadísticas"
          subtitle="Contra cada rival y compañero"
          onClick={() => setView('stats')}
        />
        <MenuCard
          icon={<FlameIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="Pica-Pica"
          subtitle="Récord y diferencial contra cada rival"
          onClick={() => setView('picaPica')}
        />
      </div>

      <div className="space-y-2.5">
        <SectionLabel>Competencia y comunidad</SectionLabel>
        <MenuCard
          icon={<CrownIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="Ranking general"
          subtitle="Mirá cómo estás parado"
          badge={
            rankPosition != null && (
              <span className="text-sm font-bold shrink-0" style={{ color: 'var(--color-ember-500)' }}>
                #{rankPosition}
              </span>
            )
          }
          onClick={() => setView('ranking')}
        />
        <MenuCard
          icon={<InfoIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="¿Cómo funciona el Elo?"
          subtitle="Una explicación simple, sin fórmulas"
          onClick={() => setView('eloHelp')}
        />
        <MenuCard
          icon={<CalendarIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="Temporadas"
          subtitle="Cómo te fue cada año"
          onClick={() => setView('seasons')}
        />
        {onOpenTournaments && (
          <MenuCard
            icon={<TrophyIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
            label="Torneos"
            subtitle="Armá uno o seguí uno en curso"
            badge={
              activeTournaments != null &&
              activeTournaments > 0 && (
                <span className="flex items-center gap-1.5 text-xs font-bold shrink-0" style={{ color: GREEN }}>
                  <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ backgroundColor: GREEN }} />
                  {activeTournaments} activo{activeTournaments === 1 ? '' : 's'}
                </span>
              )
            }
            onClick={onOpenTournaments}
          />
        )}
        <MenuCard
          icon={<PeopleIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="Jugadores"
          subtitle="Todos los registrados"
          badge={
            playerCount != null && (
              <span className="text-sm font-bold shrink-0" style={{ color: 'var(--color-ember-500)' }}>
                {playerCount}
              </span>
            )
          }
          onClick={() => setView('players')}
        />
        <MenuCard
          icon={<ShareIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="Invitar gente"
          subtitle="Código del grupo, para compartir"
          onClick={() => setView('inviteCode')}
        />
      </div>

      <div className="space-y-2.5">
        <SectionLabel>Gestión y cuenta</SectionLabel>
        <MenuCard
          icon={<ShieldIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="Modo administrador"
          subtitle={user.is_admin ? 'Activado' : 'Gestioná usuarios y partidos'}
          badge={<Switch on={user.is_admin ?? false} />}
          onClick={() => setView(user.is_admin ? 'admin' : 'unlock')}
        />
        <MenuCard
          icon={<InfoIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="Ver tutorial"
          subtitle="Cargar partida, ranking, historial y torneos"
          onClick={() => onReplayTutorial('member')}
        />
        {user.is_admin && (
          <MenuCard
            icon={<ShieldIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
            label="Ver tutorial de admin"
            subtitle="Invitar, cargar jugadores y el panel de admin"
            onClick={() => onReplayTutorial('admin')}
          />
        )}
        {user.is_super_admin && (
          <MenuCard
            icon={<ShieldIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
            label="Super admin"
            subtitle="Todos los grupos de la app"
            onClick={() => setView('superAdmin')}
          />
        )}
        <MenuCard
          icon={<LogoutIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />}
          label="Salir de este grupo"
          subtitle={`Dejás de ver ${currentGroup.name} en este dispositivo`}
          onClick={() => {
            setLeaveError(null)
            setConfirmingLeave(true)
          }}
        />
      </div>

      {leaveError && (
        <p className="text-sm text-center" style={{ color: '#d9695f' }}>
          {leaveError}
        </p>
      )}

      <button
        type="button"
        onClick={() => setConfirmingLogout(true)}
        className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl border font-bold"
        style={{ borderColor: '#d9695f', color: '#d9695f' }}
      >
        <LogoutIcon className="w-5 h-5" />
        Cerrar sesión
      </button>

      <ConfirmDialog
        open={confirmingLogout}
        title="¿Cerrar sesión?"
        message="Vas a salir de todos tus grupos en este dispositivo. La próxima vez vas a tener que crear uno o unirte con un código."
        confirmLabel="Cerrar sesión"
        danger
        onConfirm={() => {
          setConfirmingLogout(false)
          onLogout()
        }}
        onCancel={() => setConfirmingLogout(false)}
      />

      <ConfirmDialog
        open={confirmingLeave}
        title={`¿Salir de ${currentGroup.name}?`}
        message="Dejás de verlo en este dispositivo. Tu usuario, tus partidos y tu Elo quedan intactos: si querés volver, te unís de nuevo con el código y elegís tu mismo usuario de la lista."
        confirmLabel={leaving ? 'Saliendo...' : 'Salir del grupo'}
        danger
        onConfirm={async () => {
          if (leaving) return
          setLeaving(true)
          const err = await onLeaveGroup()
          setLeaving(false)
          setConfirmingLeave(false)
          if (err) setLeaveError(err)
        }}
        onCancel={() => setConfirmingLeave(false)}
      />
    </div>
  )
}
