import type { ActiveMatch } from '../types'
import { TARGET_SCORE } from '../types'
import { Scoreboard } from './Scoreboard'
import { ManoBadge } from './ManoBadge'
import { ChatIcon, PencilIcon } from './icons'
import { BetaBadge } from './BetaBadge'
import { ConfirmDialog } from './Dialog'
import { useElapsedSeconds } from '../state/useElapsedSeconds'
import { formatDuration } from '../lib/formatDuration'
import { ScreenHeader } from './ScreenHeader'

export function MatchLive({
  match,
  onAdd,
  onSub,
  onConfirmFinish,
  onBackToScoreboard,
  onEnterPicaPica,
  onEditLastPicaPica,
  onBack,
  onOpenKak,
  onOpenMatchChat,
  unreadMatchChat,
}: {
  match: ActiveMatch
  onAdd: (team: 'A' | 'B') => void
  onSub: (team: 'A' | 'B') => void
  onConfirmFinish: () => void
  onBackToScoreboard: () => void
  onEnterPicaPica: () => void
  onEditLastPicaPica: () => void
  onBack: () => void
  onOpenKak?: () => void
  onOpenMatchChat?: () => void
  unreadMatchChat?: number
}) {
  // No se puede corregir si esa ronda fue la que terminó el partido (acá
  // nunca pasa, porque un partido terminado no vuelve a mostrar esta
  // pantalla) ni mientras se está jugando una ronda nueva.
  const canEditLastPicaPica = !match.inPicaPica && match.picaPicaRoundsHistory.length > 0
  const elapsed = useElapsedSeconds(match.startedAt)

  // Diferencial acumulado de TODAS las rondas de pica-pica ya cerradas (no
  // de la ronda en curso, que se muestra aparte dentro de PicaPica.tsx): es
  // el mismo total que se ve al terminar el partido (ver MatchResultCard).
  const picaPicaDiff = match.picaPicaTotalA - match.picaPicaTotalB

  return (
    <div className="screen-fill flex flex-col">
      <ScreenHeader
        title="Anotador"
        onBack={onBack}
        subtitle={formatDuration(elapsed)}
        action={
          (onOpenKak || onOpenMatchChat) && (
            <div className="flex items-center gap-2 shrink-0">
              {onOpenMatchChat && (
                <button
                  type="button"
                  onClick={onOpenMatchChat}
                  aria-label="Chat del partido"
                  className="relative flex items-center justify-center w-9 h-9 shrink-0 rounded-full border"
                  style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'var(--color-wood-700)' }}
                >
                  <ChatIcon className="w-4 h-4" style={{ color: 'var(--color-ember-500)' }} />
                  {!!unreadMatchChat && (
                    <span
                      className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center"
                      style={{ backgroundColor: 'var(--color-rojo-600)', color: 'var(--color-paper-50)' }}
                    >
                      {unreadMatchChat > 9 ? '9+' : unreadMatchChat}
                    </span>
                  )}
                </button>
              )}
              {onOpenKak && (
                <button
                  type="button"
                  onClick={onOpenKak}
                  className="flex items-center gap-1.5 shrink-0 rounded-full border px-3 py-1.5"
                  style={{
                    borderColor: 'var(--color-ember-600)',
                    backgroundColor: 'var(--color-wood-700)',
                    color: 'var(--color-ember-500)',
                  }}
                >
                  <ChatIcon className="w-3.5 h-3.5" />
                  <span className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--color-paper-50)' }}>
                    Kak
                  </span>
                  <BetaBadge />
                </button>
              )}
            </div>
          )
        }
      />

      <div className="flex-1 min-h-0 flex flex-col">
        <Scoreboard
          left={{
            label: match.teamAName,
            score: match.scoreA,
            onAdd: () => onAdd('A'),
            onSub: () => onSub('A'),
            badge: match.manoTeam === 'A' ? <ManoBadge /> : undefined,
          }}
          right={{
            label: match.teamBName,
            score: match.scoreB,
            onAdd: () => onAdd('B'),
            onSub: () => onSub('B'),
            badge: match.manoTeam === 'B' ? <ManoBadge /> : undefined,
          }}
        />
      </div>

      {match.picaPicaRoundsHistory.length > 0 && (
        <p className="text-center font-num text-xs opacity-70 mb-2" style={{ color: 'var(--color-paper-100)' }}>
          {picaPicaDiff === 0 && 'Pica-pica: empatado'}
          {picaPicaDiff > 0 && `Pica-pica: +${picaPicaDiff} para ${match.teamAName}`}
          {picaPicaDiff < 0 && `Pica-pica: +${-picaPicaDiff} para ${match.teamBName}`}
        </p>
      )}

      {match.pairings.length === 3 && (
        <button
          type="button"
          onClick={onEnterPicaPica}
          className="w-full py-3 rounded-xl font-poster text-xl tracking-wide border"
          style={{ borderColor: 'var(--color-ember-600)', color: 'var(--color-ember-500)' }}
        >
          Pica-pica
        </button>
      )}

      {canEditLastPicaPica && (
        <button
          type="button"
          onClick={onEditLastPicaPica}
          className="w-full flex items-center justify-center gap-1.5 py-2 mt-2 text-xs font-semibold rounded-full border"
          style={{ color: 'var(--color-paper-200)', borderColor: 'rgba(203, 170, 106, 0.25)' }}
        >
          <PencilIcon className="w-3 h-3 opacity-70" />
          Corregir último pica-pica
        </button>
      )}

      <ConfirmDialog
        open={match.status === 'confirming'}
        title="¿Partido terminado?"
        message={`${match.scoreA >= TARGET_SCORE ? match.teamAName : match.teamBName} llegó a ${TARGET_SCORE} puntos. Resultado final: ${match.scoreA} - ${match.scoreB}.`}
        confirmLabel="Confirmar resultado"
        cancelLabel="Volver al marcador"
        onConfirm={onConfirmFinish}
        onCancel={onBackToScoreboard}
      />
    </div>
  )
}
