import { useState } from 'react'
import { placeMatchstick, TALLY_SEGMENTS, type TallySegment } from '../lib/tally'

function Matchstick({ segment, falls }: { segment: TallySegment; falls: boolean }) {
  const { cx, cy, length, width, angleDeg } = placeMatchstick(segment)

  return (
    <g className={falls ? 'fosforo-cae' : undefined} style={{ filter: 'drop-shadow(0 1px 1px rgba(0,0,0,.65))' }}>
      <image
        href="/matchstick.webp"
        x={cx - width / 2}
        y={cy - length / 2}
        width={width}
        height={length}
        transform={`rotate(${angleDeg} ${cx} ${cy})`}
        preserveAspectRatio="none"
      />
    </g>
  )
}

export function TallyGroup({ count }: { count: number }) {
  const n = Math.max(0, Math.min(5, count))
  // Solo cae el fósforo que se acaba de sumar: los que ya estaban al abrir la
  // pantalla (o quedaron después de restar) aparecen quietos en su lugar.
  const [resting, setResting] = useState(n)
  if (n < resting) setResting(n)
  return (
    <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden>
      <rect x={5} y={5} width={22} height={22} rx={1} fill="none" stroke="var(--color-paper-200)" strokeWidth={1} strokeDasharray="2 3" opacity={0.32} />
      {TALLY_SEGMENTS.slice(0, n).map((seg, i) => (
        <Matchstick key={i} segment={seg} falls={i >= resting} />
      ))}
    </svg>
  )
}
