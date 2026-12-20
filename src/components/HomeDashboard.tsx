import { useState } from 'react'
import type { ActiveMatch } from '../types'
import type { LiveMatch } from '../state/useLiveMatches'
import { ChatIcon, ChevronRightIcon, PeopleIcon, PlusIcon, TrophyIcon } from './icons'
import { BetaBadge } from './BetaBadge'
import { ConfirmDialog, Overlay } from './Dialog'
import { MatchProgressionChart } from './MatchProgressionChart'
import { SunEmblem } from './SunEmblem'

export function HomeDashboard({
  activeMatch,
  liveMatches,
  unreadFor,
  onOpenChat,
  onNewMatch,
  onResumeMatch,
  onDiscardAndNew,
  onOpenTournaments,
  onOpenKak,
}: {
  activeMatch: ActiveMatch | null
  liveMatches: LiveMatch[] | null
  unreadFor: (matchId: string, totalCount: number) => number
  onOpenChat: (matchId: string) => void
  onNewMatch: () => void
  onResumeMatch: () => void
  onDiscardAndNew?: () => void
  onOpenTournaments?: () => void
  onOpenKak?: () => void
}) {
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)
  const [viewingLiveId, setViewingLiveId] = useState<string | null>(null)
  // El partido propio ya tiene su propia tarjeta ("Partido en curso") más
  // arriba: esta lista es para ver el de los demás.
  const othersLive = liveMatches?.filter((m) => m.id !== activeMatch?.id) ?? []
  // Se deriva de la lista en vez de guardar una copia aparte, para que el
  // próximo sondeo de useLiveMatches (cada 15s) actualice solo el gráfico
  // mientras el modal sigue abierto — "en vivo" de verdad, no una foto fija
  // de cuando se tocó la tarjeta.
  const viewingLive = othersLive.find((m) => m.id === viewingLiveId) ?? null

  return (
    // Espaciadores en vez de centrar todo junto: así el logo queda un poco
    // arriba del centro y los botones un poco más abajo, como se pidió. El
    // logo nuevo trae más contenido (cartas + subtítulo) que el wordmark
    // viejo, así que se agranda un poco y se achica el hueco de abajo para
    // que el bloque entero quede más centrado, sin tanto vacío al final.
    <div className="screen-fill-no-header flex flex-col items-center">
      <div className="flex-[2]" />
      <img src="/home-hero.webp" alt="Osobuco — Envido, Truco" className="w-72" />
      <div className="flex-[2]" />
      <div className="w-full space-y-3">
        <button
          type="button"
          onClick={activeMatch ? onResumeMatch : onNewMatch}
          className="w-full flex items-center gap-4 rounded-2xl px-4 py-4 text-left border-2"
          style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'var(--color-rojo-600)' }}
        >
          <PeopleIcon className="w-7 h-7 shrink-0" style={{ color: 'var(--color-paper-50)' }} />
          <div className="flex-1 min-w-0">
            <p className="font-poster text-lg" style={{ color: 'var(--color-paper-50)' }}>
              {activeMatch ? 'Partido en curso' : 'Nuevo partido'}
            </p>
          </div>
          {activeMatch && (
            <span className="font-num text-sm font-bold shrink-0" style={{ color: 'var(--color-paper-50)' }}>
              {activeMatch.scoreA} – {activeMatch.scoreB}
            </span>
          )}
          <ChevronRightIcon className="w-5 h-5 shrink-0 opacity-70" style={{ color: 'var(--color-paper-50)' }} />
        </button>

        {activeMatch && (
          <button
            type="button"
            onClick={() => setConfirmingDiscard(true)}
            className="w-full flex items-center gap-4 rounded-2xl px-4 py-4 text-left border"
            style={{ borderColor: 'var(--color-wood-600)' }}
          >
            <PlusIcon className="w-7 h-7 shrink-0" style={{ color: 'var(--color-paper-100)' }} />
            <div className="flex-1 min-w-0">
              <p className="font-poster text-lg" style={{ color: 'var(--color-paper-50)' }}>
                Nuevo partido
              </p>
            </div>
            <ChevronRightIcon className="w-5 h-5 shrink-0 opacity-50" style={{ color: 'var(--color-paper-100)' }} />
          </button>
        )}

        {onOpenTournaments && (
          <button
            type="button"
            onClick={onOpenTournaments}
            className="w-full flex items-center gap-4 rounded-2xl px-4 py-4 text-left border"
            style={{ borderColor: 'var(--color-wood-600)' }}
          >
            <TrophyIcon className="w-7 h-7 shrink-0" style={{ color: 'var(--color-paper-100)' }} />
            <div className="flex-1 min-w-0">
              <p className="font-poster text-lg" style={{ color: 'var(--color-paper-50)' }}>
                Torneos
              </p>
            </div>
            <ChevronRightIcon className="w-5 h-5 shrink-0 opacity-50" style={{ color: 'var(--color-paper-100)' }} />
          </button>
        )}

        {onOpenKak && (
          <button
            type="button"
            onClick={onOpenKak}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border font-bold text-sm"
            style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
          >
            <ChatIcon className="w-4 h-4" />
            Llamar a Kak
            <BetaBadge />
          </button>
        )}

        {othersLive.length > 0 && (
          <div className="space-y-2 pt-2">
            <p
              className="text-xs tracking-widest uppercase font-bold text-center flex items-center justify-center gap-1.5"
              style={{ color: 'var(--color-ember-500)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ backgroundColor: 'var(--color-ember-500)' }} />
              En vivo ahora
            </p>
            {othersLive.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewingLiveId(m.id)}
                className="w-full rounded-2xl border px-4 py-3 text-left"
                style={{ borderColor: 'rgba(203, 170, 106, 0.2)' }}
              >
                {/* En 1 vs 1 el nombre de "equipo" ya es el del jugador (ver
                    MatchSetup): esta línea de arriba mostraría los mismos
                    dos nombres que la de abajo, repetidos sin necesidad. */}
                {(m.team_a_player_names.length > 1 || m.team_b_player_names.length > 1) && (
                  <p className="text-sm truncate" style={{ color: 'var(--color-paper-100)' }}>
                    {m.team_a_player_names.join(', ')} <span className="opacity-40">vs</span>{' '}
                    {m.team_b_player_names.join(', ')}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2">
                  <p className="font-num text-lg font-bold mt-0.5 truncate" style={{ color: 'var(--color-ember-500)' }}>
                    {m.team_a_name} {m.score_a} – {m.score_b} {m.team_b_name}
                  </p>
                  {unreadFor(m.id, m.message_count) > 0 && (
                    <span
                      className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center"
                      style={{ backgroundColor: 'var(--color-rojo-600)', color: 'var(--color-paper-50)' }}
                    >
                      {unreadFor(m.id, m.message_count) > 9 ? '9+' : unreadFor(m.id, m.message_count)}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex-[1]" />

      <ConfirmDialog
        open={confirmingDiscard}
        title="¿Empezar de cero?"
        message="El partido en curso se va a eliminar."
        confirmLabel="Empezar de cero"
        danger
        onConfirm={() => {
          setConfirmingDiscard(false)
          onDiscardAndNew?.()
        }}
        onCancel={() => setConfirmingDiscard(false)}
      />

      {viewingLive && (
        <Overlay onDismiss={() => setViewingLiveId(null)}>
          {(viewingLive.team_a_player_names.length > 1 || viewingLive.team_b_player_names.length > 1) && (
            <p className="text-center text-xs opacity-60 mb-1" style={{ color: 'var(--color-paper-100)' }}>
              {viewingLive.team_a_player_names.join(', ')} <span className="opacity-60">vs</span>{' '}
              {viewingLive.team_b_player_names.join(', ')}
            </p>
          )}
          <div className="flex items-center justify-center gap-2 mb-3">
            <span
              className="font-poster truncate rounded-full border px-2.5 text-sm max-w-[30%]"
              style={{ color: 'var(--color-paper-50)', backgroundColor: 'var(--color-wood-700)', borderColor: 'var(--color-ember-600)' }}
            >
              {viewingLive.team_a_name}
            </span>
            <span className="font-num text-xl font-bold shrink-0" style={{ color: 'var(--color-ember-500)' }}>
              {viewingLive.score_a}
            </span>
            <SunEmblem className="w-5 h-5 shrink-0" />
            <span className="font-num text-xl font-bold shrink-0" style={{ color: 'var(--color-ember-500)' }}>
              {viewingLive.score_b}
            </span>
            <span
              className="font-poster truncate rounded-full border px-2.5 text-sm max-w-[30%]"
              style={{ color: 'var(--color-paper-50)', backgroundColor: 'var(--color-wood-700)', borderColor: 'var(--color-ember-600)' }}
            >
              {viewingLive.team_b_name}
            </span>
          </div>
          {viewingLive.pica_pica_played && (
            <p className="text-center font-num text-xs opacity-70 mb-2" style={{ color: 'var(--color-paper-100)' }}>
              {viewingLive.pica_pica_total_a === viewingLive.pica_pica_total_b && 'Pica-pica: empatado'}
              {viewingLive.pica_pica_total_a > viewingLive.pica_pica_total_b &&
                `Pica-pica: +${viewingLive.pica_pica_total_a - viewingLive.pica_pica_total_b} para ${viewingLive.team_a_name}`}
              {viewingLive.pica_pica_total_a < viewingLive.pica_pica_total_b &&
                `Pica-pica: +${viewingLive.pica_pica_total_b - viewingLive.pica_pica_total_a} para ${viewingLive.team_b_name}`}
            </p>
          )}
          {viewingLive.score_events.length > 0 ? (
            <MatchProgressionChart
              teamAName={viewingLive.team_a_name}
              teamBName={viewingLive.team_b_name}
              scoreEvents={viewingLive.score_events}
              durationSeconds={
                viewingLive.started_at
                  ? Math.max(1, Math.round((Date.now() - new Date(viewingLive.started_at).getTime()) / 1000))
                  : null
              }
              footerLabel="Minutos de partido, hasta ahora"
            />
          ) : (
            <p className="text-sm text-center opacity-60 py-6">Todavía no hay puntos para graficar.</p>
          )}

          <button
            type="button"
            onClick={() => onOpenChat(viewingLive.id)}
            className="relative w-full flex items-center justify-center gap-2 py-2.5 mt-4 rounded-xl border font-bold text-sm"
            style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
          >
            <ChatIcon className="w-4 h-4" />
            Comentarios
            {unreadFor(viewingLive.id, viewingLive.message_count) > 0 && (
              <span
                className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center"
                style={{ backgroundColor: 'var(--color-rojo-600)', color: 'var(--color-paper-50)' }}
              >
                {unreadFor(viewingLive.id, viewingLive.message_count) > 9
                  ? '9+'
                  : unreadFor(viewingLive.id, viewingLive.message_count)}
              </span>
            )}
          </button>
        </Overlay>
      )}
    </div>
  )
}
