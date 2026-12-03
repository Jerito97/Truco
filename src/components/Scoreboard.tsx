import type { ReactNode } from 'react'
import { ScoreColumn } from './ScoreColumn'

function CircleButton({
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
      className="flex items-center justify-center rounded-full w-14 h-14 sm:w-16 sm:h-16 text-3xl sm:text-4xl font-bold select-none
        active:scale-95 transition-transform active:translate-y-[1px]
        disabled:opacity-30 disabled:pointer-events-none border-2"
      style={
        variant === 'add'
          ? {
              backgroundColor: 'var(--color-rojo-600)',
              borderColor: 'var(--color-ember-600)',
              color: 'var(--color-paper-50)',
            }
          : {
              backgroundColor: 'transparent',
              borderColor: 'var(--color-wood-600)',
              color: 'var(--color-paper-100)',
            }
      }
    >
      {variant === 'add' ? '+' : '−'}
    </button>
  )
}

// Sol de Mayo chico, puramente decorativo, centrado sobre la línea que separa
// los fósforos de los dos equipos. pointer-events-none para que nunca se
// coma el toque que tiene que llegar al botón de sumar punto de abajo.
function SunEmblem() {
  return (
    <svg
      viewBox="0 0 48 48"
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 sm:w-7 sm:h-7 z-10"
      aria-hidden="true"
    >
      <g fill="var(--color-ember-500)">
        {Array.from({ length: 12 }).map((_, i) => (
          <polygon key={i} points="24,2 27,13 21,13" transform={`rotate(${i * 30} 24 24)`} />
        ))}
      </g>
      <circle cx="24" cy="24" r="11" fill="var(--color-wood-950)" stroke="var(--color-ember-500)" strokeWidth="2" />
    </svg>
  )
}

interface Side {
  label: string
  score: number
  onAdd: () => void
  onSub: () => void
  badge?: ReactNode
}

export function Scoreboard({
  left,
  right,
  size = 'normal',
}: {
  left: Side
  right: Side
  size?: 'normal' | 'compact'
}) {
  return (
    <div className="flex-1 min-h-0 flex flex-col px-1 py-3 sm:px-2 sm:py-4">
      <div
        className="grid grid-cols-2 gap-2 pb-3 mb-4 border-b shrink-0"
        style={{ borderColor: 'rgba(203, 170, 106, 0.25)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {left.badge}
          <h3
            className={`font-poster truncate rounded-full border px-2.5 ${size === 'compact' ? 'text-base' : 'text-lg sm:text-2xl'}`}
            style={{
              color: 'var(--color-paper-50)',
              backgroundColor: 'var(--color-wood-700)',
              borderColor: 'var(--color-ember-600)',
            }}
          >
            {left.label}
          </h3>
          <span
            className={`font-num font-bold ${size === 'compact' ? 'text-xl' : 'text-2xl sm:text-3xl'}`}
            style={{ color: 'var(--color-ember-500)' }}
          >
            {left.score}
          </span>
        </div>
        <div className="flex items-center gap-1.5 justify-end min-w-0">
          <span
            className={`font-num font-bold ${size === 'compact' ? 'text-xl' : 'text-2xl sm:text-3xl'}`}
            style={{ color: 'var(--color-ember-500)' }}
          >
            {right.score}
          </span>
          <h3
            className={`font-poster truncate text-right rounded-full border px-2.5 ${size === 'compact' ? 'text-base' : 'text-lg sm:text-2xl'}`}
            style={{
              color: 'var(--color-paper-50)',
              backgroundColor: 'var(--color-wood-700)',
              borderColor: 'var(--color-ember-600)',
            }}
          >
            {right.label}
          </h3>
          {right.badge}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex items-stretch">
        <div className="flex flex-col justify-center gap-3 sm:gap-4 pr-2 sm:pr-3">
          <CircleButton onClick={left.onAdd} variant="add" label={`Sumar punto a ${left.label}`} />
          <CircleButton onClick={left.onSub} variant="sub" label={`Restar punto a ${left.label}`} disabled={left.score <= 0} />
        </div>

        {/* Todo el lado izquierdo/derecho de los fósforos suma un punto, no solo el
            recuadro chico de cada columna: es un blanco de toque mucho más grande
            que los botones +/-. El borde reemplaza al divisor central que había antes. */}
        <div className="relative flex-1 min-w-0 flex items-stretch">
          <SunEmblem />
          <button
            type="button"
            onClick={left.onAdd}
            aria-label={`Sumar punto a ${left.label}`}
            className="flex-1 min-w-0 flex justify-end pr-3 sm:pr-5 active:scale-[0.98] transition-transform"
            style={{ borderRight: '1px solid rgba(94, 61, 21, 0.4)' }}
          >
            <ScoreColumn score={left.score} align="left" />
          </button>
          <button
            type="button"
            onClick={right.onAdd}
            aria-label={`Sumar punto a ${right.label}`}
            className="flex-1 min-w-0 flex justify-start pl-3 sm:pl-5 active:scale-[0.98] transition-transform"
          >
            <ScoreColumn score={right.score} align="right" />
          </button>
        </div>

        <div className="flex flex-col justify-center gap-3 sm:gap-4 pl-2 sm:pl-3">
          <CircleButton onClick={right.onAdd} variant="add" label={`Sumar punto a ${right.label}`} />
          <CircleButton onClick={right.onSub} variant="sub" label={`Restar punto a ${right.label}`} disabled={right.score <= 0} />
        </div>
      </div>
    </div>
  )
}
