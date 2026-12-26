import type { ReactNode } from 'react'
import { BackIcon } from './icons'

// Encabezado ornamental para las pantallas de nivel superior que no tienen
// botón de "volver" (se llega a ellas desde la barra de abajo, no
// navegando): el título y un adorno de línea-rombo-línea debajo, para que el título no quede flotando sin ancla visual. También
// sirve para pantallas navegadas con "volver" (onBack) que quieran el mismo
// tratamiento de título.
export function ScreenHeader({
  title,
  subtitle,
  action,
  leading,
  onBack,
}: {
  title: ReactNode
  subtitle?: string
  action?: ReactNode
  // Contenido extra del lado izquierdo, junto a la flecha de volver (para
  // algo que no tiene que competir por espacio con lo que vaya en `action`,
  // a la derecha).
  leading?: ReactNode
  onBack?: () => void
}) {
  // Grande, pero lo justo para que un título largo entre entero (80px son los
  // márgenes de los costados; 0.7 es el ancho de una letra ancha de Rye).
  const length = typeof title === 'string' ? title.length : 0
  const fontSize = leading ? 21 : `min(30px, calc((min(100vw, 448px) - 80px) / ${Math.max(length, 1) * 0.7}))`

  return (
    <div className="relative -mx-4 px-4 pt-2 pb-1 text-center">
      <div className="relative">
        {(onBack || leading) && (
          <div className="absolute left-0 top-1/2 -translate-y-1/2 flex items-center gap-2">
            {onBack && (
              <button type="button" onClick={onBack} aria-label="Volver">
                <BackIcon className="w-5 h-5" style={{ color: 'var(--color-paper-100)' }} />
              </button>
            )}
            {leading}
          </div>
        )}
        <h2 className="font-poster leading-tight truncate px-6" style={{ color: 'var(--color-paper-50)', fontSize }}>
          {title}
        </h2>
        {action && <div className="absolute right-0 top-1/2 -translate-y-1/2">{action}</div>}
      </div>
      <div className="flex items-center justify-center gap-2.5 mt-1.5">
        <span
          className="h-px w-10"
          style={{ backgroundImage: 'linear-gradient(to left, rgba(203, 170, 106, 0.6), transparent)' }}
        />
        <span className="w-1.5 h-1.5 rotate-45 shrink-0" style={{ backgroundColor: 'var(--color-ember-500)' }} />
        <span
          className="h-px w-10"
          style={{ backgroundImage: 'linear-gradient(to right, rgba(203, 170, 106, 0.6), transparent)' }}
        />
      </div>
      {subtitle && <p className="text-xs opacity-60 mt-2.5">{subtitle}</p>}
    </div>
  )
}
