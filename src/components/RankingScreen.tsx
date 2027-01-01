import { useEffect, useMemo, useState } from 'react'
import type { Tier } from '../../api/_lib/tier'
import { INITIAL_ELO } from '../../api/_lib/elo'
import { seasonYearOf } from '../../api/_lib/seasonYear'
import type { User } from '../types'
import { FlameIcon } from './icons'
import { PlayerProfileScreen } from './PlayerProfileScreen'
import { TierTag } from './PlayerStats'
import { useScrollToTop } from '../state/useScrollToTop'
import { ScreenHeader } from './ScreenHeader'

export interface LeaderboardEntry {
  id: string
  name: string
  played: number
  won: number
  streak: number
  elo_rating: number
  // Tier relativo a todo el grupo (ver api/_lib/tier.ts), ya calculado y
  // guardado en el servidor; null si está "En calibración".
  eloTier: Tier | null
  previousTier: Tier | null
  // Menos de CALIBRATION_GAMES partidos generales jugados: todavía no
  // asienta un nivel real, así que no tiene sentido mirarlo como una
  // posición fija.
  calibrating: boolean
}

const MEDALS = ['🥇', '🥈', '🥉']

type SortMode = 'elo' | 'performance' | 'wins' | 'active' | 'streak'

const SORT_LABEL: Record<SortMode, string> = {
  elo: 'Elo',
  performance: 'Rendimiento',
  wins: 'Más victorias',
  active: 'Más activo',
  streak: 'Mejor racha',
}

// Desempate siempre igual (más partidos, después nombre) para que el orden
// no "salte" sin sentido entre jugadores empatados en el criterio principal.
export function sortRows(rows: LeaderboardEntry[], mode: SortMode): LeaderboardEntry[] {
  const byTiebreak = (a: LeaderboardEntry, b: LeaderboardEntry) => b.played - a.played || a.name.localeCompare(b.name)
  const sorted = [...rows]
  if (mode === 'elo') {
    // Elo primero; a igual Elo, rendimiento (%), después actividad, después
    // nombre: el mismo criterio que ya usaba "Rendimiento", pero recién
    // como desempate en vez de ser lo principal.
    sorted.sort(
      (a, b) =>
        b.elo_rating - a.elo_rating || b.won / b.played - a.won / a.played || byTiebreak(a, b),
    )
  } else if (mode === 'wins') {
    sorted.sort((a, b) => b.won - a.won || byTiebreak(a, b))
  } else if (mode === 'active') {
    sorted.sort((a, b) => b.played - a.played || b.won - a.won || a.name.localeCompare(b.name))
  } else if (mode === 'streak') {
    sorted.sort((a, b) => b.streak - a.streak || byTiebreak(a, b))
  } else {
    sorted.sort((a, b) => b.won / b.played - a.won / a.played || byTiebreak(a, b))
  }
  return sorted
}

// Entre el 1° de enero y el primer partido del año el servidor manda a todos en
// 1000: ahí no hay puestos todavía. Con un solo partido ya dejan de estar iguales.
export function seasonPending(rows: Pick<LeaderboardEntry, 'elo_rating'>[]): boolean {
  return rows.length > 0 && rows.every((r) => r.elo_rating === INITIAL_ELO)
}

export function RankingScreen({ currentUser, onBack }: { currentUser: User; onBack: () => void }) {
  useScrollToTop()
  const [sortMode, setSortMode] = useState<SortMode>('elo')
  const [rows, setRows] = useState<LeaderboardEntry[] | null>(null)
  const [error, setError] = useState(false)
  const [selected, setSelected] = useState<User | null>(null)

  useEffect(() => {
    setRows(null)
    setError(false)
    fetch(`/api/leaderboard?userId=${currentUser.id}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<LeaderboardEntry[]>
      })
      .then(setRows)
      .catch(() => setError(true))
  }, [currentUser.id])

  const sortedRows = useMemo(() => (rows ? sortRows(rows, sortMode) : null), [rows, sortMode])
  const myIndex = sortedRows?.findIndex((r) => r.id === currentUser.id) ?? -1

  const unranked = sortMode === 'elo' && rows !== null && seasonPending(rows)

  const goToMyRow = () => {
    document.getElementById(`rank-row-${currentUser.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  if (selected) {
    return <PlayerProfileScreen player={selected} currentUser={currentUser} onBack={() => setSelected(null)} />
  }

  return (
    <div className="screen-fill flex flex-col gap-4">
      <ScreenHeader title="Ranking general" onBack={onBack} />

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => setSortMode('elo')}
          className={`py-2.5 rounded-xl font-bold text-sm ${sortMode === 'elo' ? 'btn-oro' : 'btn-madera'}`}
        >
          {SORT_LABEL.elo}
        </button>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(SORT_LABEL) as SortMode[])
            .filter((m) => m !== 'elo')
            .map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSortMode(m)}
                className={`py-2.5 rounded-xl font-bold text-sm ${sortMode === m ? 'btn-oro' : 'btn-madera'}`}
              >
                {SORT_LABEL[m]}
              </button>
            ))}
        </div>
      </div>

      <div className="flex-1 flex flex-col gap-4 min-h-0" style={{ justifyContent: 'safe center' }}>
        {error && (
          <p className="text-sm text-center py-4" style={{ color: '#ef8a7e' }}>
            No se pudo cargar el ranking.
          </p>
        )}
        {!error && sortedRows === null && <p className="text-center opacity-60 py-6">Cargando...</p>}
        {!error && sortedRows !== null && sortedRows.length === 0 && (
          <p className="text-sm opacity-60 text-center py-4">Todavía no hay partidos jugados.</p>
        )}

        {unranked && <p className="text-sm opacity-70 text-center">La temporada {seasonYearOf(new Date())} todavía no arrancó</p>}

        {!unranked && myIndex !== -1 && sortedRows && (
          <button
            type="button"
            onClick={goToMyRow}
            className="btn-madera w-full rounded-xl px-4 py-3 flex items-center justify-between"
          >
            <span className="text-sm font-bold" style={{ color: 'var(--color-paper-50)' }}>
              Tu posición: #{myIndex + 1}
            </span>
            <span className="font-num text-sm font-bold" style={{ color: 'var(--color-ember-500)' }}>
              {sortMode === 'elo'
                ? sortedRows[myIndex].elo_rating
                : `${Math.round((sortedRows[myIndex].won / sortedRows[myIndex].played) * 100)}%`}
            </span>
          </button>
        )}

        {!error && sortedRows !== null && sortedRows.length > 0 && (
          <div className="panel divide-y rounded-2xl px-4">
            {sortedRows.map((r, i) => {
            const pct = Math.round((r.won / r.played) * 100)
            const isMe = r.id === currentUser.id
            const highlight =
              sortMode === 'elo'
                ? String(r.elo_rating)
                : sortMode === 'wins'
                  ? String(r.won)
                  : sortMode === 'active'
                    ? String(r.played)
                    : sortMode === 'streak'
                      ? r.streak > 0
                        ? (
                            <span className="inline-flex items-center gap-1 justify-end">
                              {r.streak}
                              <FlameIcon className="w-4 h-4" />
                            </span>
                          )
                        : '0'
                      : `${pct}%`
            return (
              <button
                key={r.id}
                type="button"
                id={`rank-row-${r.id}`}
                onClick={() => setSelected({ id: r.id, name: r.name })}
                className="w-full flex items-center gap-3 py-3 text-left"
              >
                {!unranked && (
                  <span className={`w-7 text-center shrink-0 ${i < 3 ? 'text-xl' : 'text-sm opacity-70'}`}>{MEDALS[i] ?? i + 1}</span>
                )}
                <span
                  className="flex-1 truncate font-bold"
                  style={{ color: isMe ? 'var(--color-ember-500)' : 'var(--color-paper-100)' }}
                >
                  {r.name}
                  {isMe && ' (vos)'}
                </span>
                {sortMode === 'elo' ? (
                  r.eloTier == null ? (
                    <span className="text-xs opacity-60 shrink-0">En calibración</span>
                  ) : (
                    <TierTag tier={r.eloTier} previousTier={r.previousTier} />
                  )
                ) : (
                  <span className="font-num text-xs opacity-60 shrink-0">
                    {r.won}V - {r.played - r.won}D
                  </span>
                )}
                <span
                  className="font-num text-sm font-bold w-14 text-right shrink-0"
                  style={{ color: 'var(--color-ember-500)' }}
                >
                  {highlight}
                </span>
              </button>
            )
          })}
          </div>
        )}
      </div>
    </div>
  )
}
