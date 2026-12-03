import type { ReactNode } from 'react'
import { BackIcon } from './icons'

// Encabezado ornamental para las pantallas de nivel superior que no tienen
// botón de "volver" (se llega a ellas desde la barra de abajo, no
// navegando): un cartelito de papel ajustado al kicker + título, nada más
// — sin ocupar más lugar del que el texto necesita. También sirve para
// pantallas navegadas con "volver" (onBack) que quieran el mismo
// tratamiento de título.
export function ScreenHeader({
  title,
  kicker = 'OSOBUCO',
  subtitle,
  action,
  onBack,
}: {
  title: string
  kicker?: string
  subtitle?: string
  action?: ReactNode
  onBack?: () => void
}) {
  return (
    <div className="relative -mx-4 px-4 pt-2 pb-1 text-center">
      <div className="relative">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Volver"
            className="absolute left-0 top-1/2 -translate-y-1/2"
          >
            <BackIcon className="w-5 h-5" style={{ color: 'var(--color-paper-100)' }} />
          </button>
        )}
        <div
          className="paper-card inline-block max-w-[calc(100%-4.5rem)] rounded-xl px-4 py-1"
          style={{ borderColor: 'var(--color-ember-600)' }}
        >
          {kicker && (
            <p
              className="text-[9px] font-bold uppercase opacity-80"
              style={{ color: 'var(--color-rojo-600)', letterSpacing: '0.25em' }}
            >
              {kicker}
            </p>
          )}
          <h2 className="font-poster text-2xl truncate" style={{ color: 'var(--color-wood-900)' }}>
            {title}
          </h2>
        </div>
        {action && <div className="absolute right-0 top-1/2 -translate-y-1/2">{action}</div>}
      </div>
      {subtitle && <p className="text-xs opacity-60 mt-2.5">{subtitle}</p>}
    </div>
  )
}
