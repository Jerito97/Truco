import type { FinishedMatch } from '../types'
import { ChevronRightIcon } from './icons'
import { joinNames } from '../lib/joinNames'

export function MatchRow({ match, onSelect }: { match: FinishedMatch; onSelect: (match: FinishedMatch) => void }) {
  // Por puntaje, no por match.winner: ese campo puede quedar desactualizado
  // si el partido se editó después desde Admin (cambiás el puntaje pero no
  // tocás el botón de ganador), y ahí el ojo del usuario manda: gana el que
  // tiene más puntos en pantalla.
  const aWins = match.score_a >= match.score_b
  // El que ganó va siempre arriba (grande y dorado) y el que perdió abajo
  // (chico y apagado), sea cual sea el equipo A o B — no el equipo A fijo
  // arriba y el B abajo, que dejaba a un ganador con letra chica.
  const winnerNames = aWins ? match.team_a_player_names : match.team_b_player_names
  const loserNames = aWins ? match.team_b_player_names : match.team_a_player_names
  const winnerScore = Math.max(match.score_a, match.score_b)
  const loserScore = Math.min(match.score_a, match.score_b)

  return (
    <button
      type="button"
      onClick={() => onSelect(match)}
      className="w-full flex items-center gap-3 rounded-2xl border px-4 py-3 text-left"
      style={{ borderColor: 'rgba(203, 170, 106, 0.2)' }}
    >
      {/* Cada puntaje en el renglón de su equipo: como el ganador va siempre
          arriba, un "11 - 30" en orden A - B parecía decir que perdió. */}
      <div className="flex-1 min-w-0 space-y-0.5">
        <div className="flex items-baseline gap-4 font-bold" style={{ color: 'var(--color-ember-500)' }}>
          <p className="flex-1 min-w-0 truncate text-base">{joinNames(winnerNames)}</p>
          <span className="font-num text-xl shrink-0">{winnerScore}</span>
        </div>
        <div className="flex items-baseline gap-4 opacity-70" style={{ color: 'var(--color-paper-100)' }}>
          <p className="flex-1 min-w-0 truncate text-sm">{joinNames(loserNames)}</p>
          <span className="font-num text-base font-semibold shrink-0">{loserScore}</span>
        </div>
      </div>

      <ChevronRightIcon className="w-4 h-4 shrink-0 opacity-40" style={{ color: 'var(--color-paper-100)' }} />
    </button>
  )
}
