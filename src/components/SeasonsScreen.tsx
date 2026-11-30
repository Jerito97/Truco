import { CalendarIcon } from './icons'
import { ScreenHeader } from './ScreenHeader'

// Placeholder mientras se arma el sistema de Elo y el cierre de temporada: acá
// va a vivir, por año, la posición final, el Elo/Tier con el que terminó cada
// uno, su mejor racha, el batacazo del año, etc. Por ahora solo visible para
// admin (ver gating en MasTab.tsx) hasta que haya algo real para mostrar.
export function SeasonsScreen({ onBack }: { onBack: () => void }) {
  return (
    <div className="screen-fill flex flex-col">
      <ScreenHeader title="Temporadas" onBack={onBack} />
      <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-6">
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center border"
          style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'rgba(203, 170, 106, 0.08)' }}
        >
          <CalendarIcon className="w-8 h-8" style={{ color: 'var(--color-ember-500)' }} />
        </div>
        <div>
          <p className="font-poster text-xl mb-1" style={{ color: 'var(--color-paper-50)' }}>
            Próximamente
          </p>
          <p className="text-sm opacity-60 max-w-xs mx-auto">
            Cada año va a quedar su propia temporada: posición final, Elo y Tier con el que terminaste, mejor racha,
            el batacazo del año y más. Todavía se está armando.
          </p>
        </div>
      </div>
    </div>
  )
}
