import { useState } from 'react'
import type { FinishedMatch, User } from '../types'
import {
  computePicaPicaMatchRecord,
  computePicaPicaPointDiff,
  computePicaPicaRivalMatchStats,
  computePicaPicaRivalStats,
  listPicaPicaDuels,
  StatBlock,
  type PicaPicaRivalStat,
} from './PlayerStats'
import { PlayerProfileScreen } from './PlayerProfileScreen'
import { ChevronRightIcon } from './icons'
import { useScrollToTop } from '../state/useScrollToTop'
import { ScreenHeader } from './ScreenHeader'

const LOST_COLOR = '#d9695f'
const dividerStyle = { backgroundColor: 'rgba(203, 170, 106, 0.25)' }
const blockStyle = { borderColor: 'rgba(203, 170, 106, 0.25)', backgroundColor: 'rgba(203, 170, 106, 0.04)' }

export type PicaPicaSortMode = 'jugados' | 'rendimiento' | 'victorias'

const SORT_LABEL: Record<PicaPicaSortMode, string> = {
  jugados: 'Más jugados',
  rendimiento: 'Mejor rendimiento',
  victorias: 'Más victorias',
}

// Mismo desempate que el resto de los rankings de la app (más jugados,
// después nombre), para que el orden no "salte" sin sentido entre dos
// rivales empatados en el criterio principal.
export function sortPicaPicaRivalStats(stats: PicaPicaRivalStat[], mode: PicaPicaSortMode): PicaPicaRivalStat[] {
  const byTiebreak = (a: PicaPicaRivalStat, b: PicaPicaRivalStat) => b.played - a.played || a.name.localeCompare(b.name)
  const sorted = [...stats]
  if (mode === 'victorias') {
    sorted.sort((a, b) => b.won - a.won || byTiebreak(a, b))
  } else if (mode === 'rendimiento') {
    sorted.sort((a, b) => b.won / b.played - a.won / a.played || byTiebreak(a, b))
  } else {
    sorted.sort(byTiebreak)
  }
  return sorted
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}

function PicaPicaRivalList({
  stats,
  mode,
  onSelectRival,
}: {
  stats: PicaPicaRivalStat[]
  mode: PicaPicaSortMode
  onSelectRival: (rivalId: string, name: string) => void
}) {
  if (stats.length === 0) {
    return <p className="text-sm opacity-60 py-4 text-center">Todavía no jugaste pica-pica contra nadie registrado.</p>
  }

  const sorted = sortPicaPicaRivalStats(stats, mode)

  return (
    <div className="divide-y" style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}>
      {sorted.map((r) => {
        const pct = Math.round((r.won / r.played) * 100)
        const highlight = mode === 'victorias' ? String(r.won) : mode === 'jugados' ? String(r.played) : `${pct}%`
        // Un duelo muy viejo sin id guardado no se puede enlazar a un
        // perfil: la fila se ve igual pero no reacciona al toque.
        const canOpenProfile = r.rivalId !== undefined
        return (
          <button
            key={r.name}
            type="button"
            disabled={!canOpenProfile}
            onClick={() => canOpenProfile && onSelectRival(r.rivalId!, r.name)}
            className="w-full flex items-center justify-between py-3 gap-2 text-left"
          >
            <span className="truncate" style={{ color: 'var(--color-paper-100)' }}>
              {r.name}
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <span className="font-num text-sm opacity-70">
                {r.won}G - {r.drawn}E - {r.lost}P
              </span>
              <span
                className="font-num text-xs opacity-60 w-10 text-right"
                style={{ color: r.pointDiff > 0 ? 'var(--color-ember-500)' : r.pointDiff < 0 ? LOST_COLOR : undefined }}
              >
                {signed(r.pointDiff)}
              </span>
              <span className="font-num text-sm font-bold w-12 text-right" style={{ color: 'var(--color-ember-500)' }}>
                {highlight}
              </span>
              {canOpenProfile && (
                <ChevronRightIcon className="w-4 h-4 opacity-40 shrink-0" style={{ color: 'var(--color-paper-100)' }} />
              )}
            </div>
          </button>
        )
      })}
    </div>
  )
}

export function PicaPicaStatsScreen({
  user,
  matches,
  onBack,
}: {
  user: User
  matches: FinishedMatch[] | null
  onBack: () => void
}) {
  useScrollToTop()
  const [selected, setSelected] = useState<User | null>(null)
  const [sortMode, setSortMode] = useState<PicaPicaSortMode>('jugados')
  // "Por partido" (si jugaste pica-pica varias veces en un mismo partido
  // contra la misma persona, cuenta como un solo resultado neto) vs. "por
  // duelo" (cada ronda cuenta aparte): arranca en partido porque es el
  // número más esperable ("jugamos pica-pica en 3 partidos"), con el detalle
  // por duelo como vista alternativa.
  const [granularity, setGranularity] = useState<'partido' | 'duelo'>('partido')

  const duels = matches ? listPicaPicaDuels(matches, user.id) : null
  const totals = matches ? computePicaPicaMatchRecord(matches, user.id) : null
  const pointDiff = duels ? computePicaPicaPointDiff(duels) : null
  const rivalStats = duels
    ? granularity === 'partido'
      ? computePicaPicaRivalMatchStats(duels)
      : computePicaPicaRivalStats(duels)
    : null

  if (selected) {
    return <PlayerProfileScreen player={selected} currentUser={user} onBack={() => setSelected(null)} />
  }

  return (
    <div className="screen-fill flex flex-col gap-5">
      <ScreenHeader title="Pica-Pica" onBack={onBack} />

      {totals === null ? (
        <p className="text-center opacity-60 py-6">Cargando...</p>
      ) : totals.played === 0 ? (
        <p className="text-sm opacity-60 text-center py-6">Todavía no jugaste ningún pica-pica.</p>
      ) : (
        <>
          <div className="flex rounded-2xl border py-5" style={blockStyle}>
            <StatBlock value={String(totals.won)} label="Ganados" valueColor="var(--color-ember-500)" />
            <div className="w-px" style={dividerStyle} />
            <StatBlock value={String(totals.drawn)} label="Empatados" />
            <div className="w-px" style={dividerStyle} />
            <StatBlock value={String(totals.lost)} label="Perdidos" valueColor={LOST_COLOR} />
          </div>

          <div className="rounded-2xl border py-4" style={blockStyle}>
            <StatBlock
              value={signed(pointDiff ?? 0)}
              label="Diferencial de puntos total"
              valueColor={(pointDiff ?? 0) > 0 ? 'var(--color-ember-500)' : (pointDiff ?? 0) < 0 ? LOST_COLOR : undefined}
            />
          </div>

          <div className="flex rounded-full border p-1 gap-1" style={{ borderColor: 'var(--color-ember-600)' }}>
            {(['partido', 'duelo'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className="flex-1 py-1.5 rounded-full text-xs font-bold text-center"
                style={{
                  backgroundColor: granularity === g ? 'var(--color-ember-500)' : 'transparent',
                  color: granularity === g ? 'var(--color-wood-950)' : 'var(--color-paper-100)',
                }}
              >
                {g === 'partido' ? 'Por partido' : 'Por duelo'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(SORT_LABEL) as PicaPicaSortMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSortMode(m)}
                className="py-2 rounded-lg font-bold text-xs border"
                style={{
                  borderColor: sortMode === m ? 'var(--color-ember-600)' : 'var(--color-wood-600)',
                  color: sortMode === m ? 'var(--color-ember-500)' : 'var(--color-paper-100)',
                }}
              >
                {SORT_LABEL[m]}
              </button>
            ))}
          </div>

          <div className="flex-1 flex flex-col min-h-0 gap-3">
            <h3 className="font-poster text-lg" style={{ color: 'var(--color-ember-500)' }}>
              Contra cada rival
            </h3>
            {/* "safe center" para que el texto de vacío quede centrado en el
                espacio que sobra, sin cortar la lista de arriba cuando hay
                muchos rivales y ya no entra en una pantalla. */}
            <div className="flex-1 flex flex-col min-h-0" style={{ justifyContent: 'safe center' }}>
              <PicaPicaRivalList
                stats={rivalStats ?? []}
                mode={sortMode}
                onSelectRival={(rivalId, name) => setSelected({ id: rivalId, name })}
              />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
