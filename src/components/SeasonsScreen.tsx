import { useEffect, useState } from 'react'
import type { User } from '../types'
import { CalendarIcon, ChevronRightIcon } from './icons'
import { ScreenHeader } from './ScreenHeader'
import { SeasonRecapScreen } from './SeasonRecapScreen'

// Cada 1° de enero el Elo arranca de cero (ver api/_lib/eloRecompute.ts), así
// que cada año calendario es su propia temporada. ?seasons=1 de
// /api/leaderboard solo devuelve años YA CERRADOS: mostrar el año en curso
// acá (campeón, batacazo, etc.) no tendría sentido porque todavía puede
// cambiar hasta el 31 de diciembre.
//
// Siempre se entra primero a este menú con una tarjeta por temporada
// cerrada (aunque haya una sola): cada 1° de enero, cuando cierra un año
// más, aparece una tarjeta nueva sola, sin que haga falta tocar nada acá.
export function SeasonsScreen({ currentUser, onBack }: { currentUser: User; onBack: () => void }) {
  const [years, setYears] = useState<number[] | null>(null)
  const [error, setError] = useState(false)
  const [selectedYear, setSelectedYear] = useState<number | null>(null)

  useEffect(() => {
    fetch(`/api/leaderboard?seasons=1&userId=${currentUser.id}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<number[]>
      })
      .then(setYears)
      .catch(() => setError(true))
  }, [currentUser.id])

  if (selectedYear !== null) {
    return <SeasonRecapScreen year={selectedYear} currentUser={currentUser} onBack={() => setSelectedYear(null)} />
  }

  return (
    <div className="screen-fill flex flex-col">
      <ScreenHeader title="Temporadas" onBack={onBack} />

      {error && (
        <p className="text-sm text-center py-4" style={{ color: '#d9695f' }}>
          No se pudieron cargar las temporadas.
        </p>
      )}
      {!error && years === null && <p className="text-center opacity-60 py-6">Cargando...</p>}

      {!error && years !== null && years.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-6">
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center border"
            style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'rgba(203, 170, 106, 0.08)' }}
          >
            <CalendarIcon className="w-8 h-8" style={{ color: 'var(--color-ember-500)' }} />
          </div>
          <p className="text-sm opacity-60 max-w-xs mx-auto">
            Todavía no terminó ninguna temporada: la de este año se va a poder ver acá recién el 1° de enero, cuando cierre.
          </p>
        </div>
      )}

      {!error && years !== null && years.length > 0 && (
        <div className="flex flex-col gap-4 mt-2">
          <div className="divide-y" style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}>
            {years.map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => setSelectedYear(y)}
                className="w-full flex items-center gap-3 py-3.5 text-left"
              >
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center border shrink-0"
                  style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'rgba(203, 170, 106, 0.08)' }}
                >
                  <CalendarIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />
                </div>
                <span className="flex-1 font-bold" style={{ color: 'var(--color-paper-50)' }}>
                  Temporada {y}
                </span>
                <ChevronRightIcon className="w-5 h-5 opacity-40 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
