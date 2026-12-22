import { useState } from 'react'
import type { ActiveMatch } from '../types'
import { EyeIcon, EyeOffIcon } from './icons'
import { useElapsedSeconds } from '../state/useElapsedSeconds'
import { formatDuration } from '../lib/formatDuration'
import { aggregatePicaPicaRounds } from '../lib/picaPica'
import { ScreenHeader } from './ScreenHeader'

// Grandes a propósito: en pica-pica se cargan tres duelos a la vez y a las
// apuradas. El tamaño sigue al ancho de la pantalla para que los cuatro
// botones de cada duelo entren también en los celulares más angostos.
function DuelButton({
  onClick,
  variant,
  label,
  disabled,
}: {
  onClick: () => void
  variant: 'add' | 'sub'
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex items-center justify-center rounded-full w-[clamp(38px,12vw,46px)] h-[clamp(38px,12vw,46px)] shrink-0 text-2xl font-bold select-none
        active:scale-95 transition-transform disabled:opacity-30 border"
      style={
        variant === 'add'
          ? { backgroundColor: 'var(--color-rojo-600)', borderColor: 'var(--color-ember-600)', color: 'var(--color-paper-50)' }
          : { backgroundColor: 'transparent', borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }
      }
    >
      {variant === 'add' ? '+' : '−'}
    </button>
  )
}

function DuelCard({
  aName,
  aScore,
  onAddA,
  onSubA,
  bName,
  bScore,
  onAddB,
  onSubB,
  accumulated,
  revealed,
  onToggleReveal,
}: {
  aName: string
  aScore: number
  onAddA: () => void
  onSubA: () => void
  bName: string
  bScore: number
  onAddB: () => void
  onSubB: () => void
  accumulated: { scoreA: number; scoreB: number } | null
  revealed: boolean
  onToggleReveal: () => void
}) {
  return (
    <div className="rounded-xl border px-1 py-3" style={{ borderColor: 'rgba(203, 170, 106, 0.25)' }}>
      <div className="flex items-center justify-between">
        <div className="flex-1 text-center min-w-0">
          <p className="text-[15px] font-bold mb-2 px-1 truncate" style={{ color: 'var(--color-paper-100)' }}>
            {aName}
          </p>
          <div className="flex items-center justify-center gap-1.5">
            <DuelButton onClick={onSubA} variant="sub" label={`Restar a ${aName}`} disabled={aScore <= 0} />
            <span className="font-num text-[28px] leading-none font-bold w-9 text-center" style={{ color: 'var(--color-paper-50)' }}>
              {aScore}
            </span>
            <DuelButton onClick={onAddA} variant="add" label={`Sumar a ${aName}`} />
          </div>
        </div>
        <span className="opacity-30 text-xs px-1 shrink-0">vs</span>
        <div className="flex-1 text-center min-w-0">
          <p className="text-[15px] font-bold mb-2 px-1 truncate" style={{ color: 'var(--color-paper-100)' }}>
            {bName}
          </p>
          <div className="flex items-center justify-center gap-1.5">
            <DuelButton onClick={onSubB} variant="sub" label={`Restar a ${bName}`} disabled={bScore <= 0} />
            <span className="font-num text-[28px] leading-none font-bold w-9 text-center" style={{ color: 'var(--color-paper-50)' }}>
              {bScore}
            </span>
            <DuelButton onClick={onAddB} variant="add" label={`Sumar a ${bName}`} />
          </div>
        </div>
      </div>

      {/* Esta pareja ya jugó alguna ronda de pica-pica antes en este mismo
          partido (el marcador de arriba es solo el de la ronda actual, que
          siempre arranca en 0): lo que llevan acumulado de las rondas
          anteriores queda tapado hasta que lo pidan. */}
      {accumulated && (
        <button
          type="button"
          onClick={onToggleReveal}
          className="w-full flex items-center justify-center gap-1.5 mt-2 pt-2 text-xs opacity-70 border-t"
          style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}
        >
          {revealed ? (
            <>
              <EyeIcon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--color-ember-500)' }} />
              <span className="font-num">
                Acumulado: {accumulated.scoreA} - {accumulated.scoreB}
              </span>
            </>
          ) : (
            <>
              <EyeOffIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Ver cómo venía esta pareja</span>
            </>
          )}
        </button>
      )}
    </div>
  )
}

export function PicaPica({
  match,
  onAdd,
  onSub,
  onClose,
  onBack,
}: {
  match: ActiveMatch
  onAdd: (duelIndex: number, team: 'A' | 'B') => void
  onSub: (duelIndex: number, team: 'A' | 'B') => void
  onClose: () => void
  onBack: () => void
}) {
  const sumA = match.picaPicaDuels.reduce((acc, d) => acc + d.scoreA, 0)
  const sumB = match.picaPicaDuels.reduce((acc, d) => acc + d.scoreB, 0)
  const diff = sumA - sumB
  const elapsed = useElapsedSeconds(match.startedAt)

  // Lo acumulado de rondas anteriores de pica-pica en este mismo partido
  // (no incluye la ronda actual, que se arma aparte en picaPicaDuels): cada
  // pareja arranca tapada y se destapa individualmente.
  const priorTotals = aggregatePicaPicaRounds(match.picaPicaRoundsHistory)
  const [revealed, setRevealed] = useState<boolean[]>(() => match.pairings.map(() => false))
  const toggleReveal = (i: number) => {
    setRevealed((prev) => prev.map((v, idx) => (idx === i ? !v : v)))
  }

  return (
    <div className="screen-fill flex flex-col">
      <ScreenHeader title="Pica-pica" onBack={onBack} subtitle={formatDuration(elapsed)} />

      <div className="flex-1 flex flex-col justify-center min-h-0 space-y-4 [@media(max-height:760px)]:space-y-2.5">
        {/* El marcador del partido no se toca desde acá (eso pasa en
            MatchLive): es solo para no perder de vista cómo va mientras se
            juega el pica-pica. */}
        <p className="text-center font-num text-sm">
          <span className="truncate" style={{ color: 'var(--color-paper-100)' }}>
            {match.teamAName}
          </span>{' '}
          <span className="font-bold text-lg" style={{ color: 'var(--color-ember-500)' }}>
            {match.scoreA}
          </span>
          <span className="opacity-30 mx-1.5">-</span>
          <span className="font-bold text-lg" style={{ color: 'var(--color-ember-500)' }}>
            {match.scoreB}
          </span>{' '}
          <span style={{ color: 'var(--color-paper-100)' }}>{match.teamBName}</span>
        </p>

        {/* Pica-pica solo es alcanzable con equipos de 3 (ver el gating en
            MatchLive.tsx y MatchSetup.tsx), así que siempre son 3 duelos. */}
        <p className="text-sm opacity-70 text-center [@media(max-height:760px)]:hidden">Tres duelos 1 contra 1, al mismo tiempo</p>

        <div className="space-y-2.5">
          {match.pairings.map((pair, i) => (
            <DuelCard
              key={i}
              aName={pair.teamAPlayerName}
              aScore={match.picaPicaDuels[i]?.scoreA ?? 0}
              onAddA={() => onAdd(i, 'A')}
              onSubA={() => onSub(i, 'A')}
              bName={pair.teamBPlayerName}
              bScore={match.picaPicaDuels[i]?.scoreB ?? 0}
              onAddB={() => onAdd(i, 'B')}
              onSubB={() => onSub(i, 'B')}
              accumulated={priorTotals[i] ?? null}
              revealed={revealed[i] ?? false}
              onToggleReveal={() => toggleReveal(i)}
            />
          ))}
        </div>

        <div className="text-center font-num text-sm opacity-80">
          {diff === 0 && 'Diferencia: 0 (no suma a nadie todavía)'}
          {diff > 0 && `Diferencia: +${diff} para ${match.teamAName}`}
          {diff < 0 && `Diferencia: +${-diff} para ${match.teamBName}`}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl font-bold border-2"
          style={{
            borderColor: 'var(--color-ember-600)',
            backgroundColor: 'var(--color-rojo-600)',
            color: 'var(--color-paper-50)',
          }}
        >
          Cerrar ronda
        </button>
      </div>
    </div>
  )
}
