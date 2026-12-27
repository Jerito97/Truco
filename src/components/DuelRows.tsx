import type { PicaPicaDuelResult } from '../types'

// Cada mano a mano del pica-pica en su renglón, con el que va ganando en
// dorado. Al terminar el partido y también mientras se está jugando.
export function DuelRows({ duels }: { duels: PicaPicaDuelResult[] }) {
  return (
    <div className="space-y-2">
      {duels.map((d, i) => (
        <div
          key={i}
          className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm rounded-xl px-3 py-2"
          style={{ backgroundColor: 'rgba(0, 0, 0, 0.15)' }}
        >
          <PlayerName name={d.aName} ahead={d.scoreA > d.scoreB} className="text-right" />
          <span className="font-num shrink-0 text-base font-bold px-1" style={{ color: 'var(--color-paper-50)' }}>
            {d.scoreA} - {d.scoreB}
          </span>
          <PlayerName name={d.bName} ahead={d.scoreB > d.scoreA} className="text-left" />
        </div>
      ))}
    </div>
  )
}

function PlayerName({ name, ahead, className }: { name: string; ahead: boolean; className: string }) {
  return (
    <span
      className={`truncate ${className}`}
      style={{ color: ahead ? 'var(--color-ember-400)' : 'var(--color-paper-100)', fontWeight: ahead ? 700 : 400 }}
    >
      {name}
    </span>
  )
}
