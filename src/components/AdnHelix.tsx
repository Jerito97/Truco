import { useId, useMemo } from 'react'
import { buildHelix, HELIX_EDGE, HELIX_GOLD, HELIX_GREY, HELIX_SHINE, HELIX_STICK, HELIX_WIDTH } from '../lib/helix'

const HEIGHT = 900

// Sin colores (todavía faltan partidos) va gris y quieta.
export function AdnHelix({ colors, className = '' }: { colors: string[] | null; className?: string }) {
  const id = useId()
  const { sticks, strands } = useMemo(() => buildHelix(HEIGHT), [])
  const metal = colors ? HELIX_GOLD : HELIX_GREY
  return (
    <svg
      className={`adn-helix ${colors ? 'adn-helix-viva' : ''} ${className}`}
      viewBox={`0 0 ${HELIX_WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="30" x2="170" y1="0" y2="0">
          {metal.map((color, i) => (
            <stop key={color} offset={i / 2} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <g fill="none">
        {sticks.map((s, i) => (
          <g key={i}>
            <path d={`M${s.x1} ${s.y}H${s.x2}`} stroke={HELIX_EDGE} strokeWidth="10" />
            <path d={`M${s.x1} ${s.y}H${s.x2}`} stroke={HELIX_STICK} strokeWidth="6.5" opacity={colors ? 1 : 0.5} />
            <ellipse
              cx={s.head}
              cy={s.y}
              rx="8.5"
              ry="6.6"
              fill={colors ? colors[s.index % colors.length] : HELIX_GREY[0]}
              stroke={HELIX_EDGE}
              strokeWidth="1.6"
            />
          </g>
        ))}
        {strands.map((s, i) => (
          <path key={i} d={s.path} stroke={HELIX_EDGE} strokeWidth="23" />
        ))}
        {[false, true].map((over) =>
          strands
            .filter((s) => s.over === over)
            .map((s, i) => (
              <g key={`${over}${i}`}>
                {over && <path d={s.crossing} stroke={HELIX_EDGE} strokeWidth="23" />}
                <path d={s.path} stroke={`url(#${id})`} strokeWidth="19" />
                <path d={s.path} stroke={HELIX_SHINE} strokeWidth="2" opacity="0.5" transform="translate(-4 0)" />
              </g>
            )),
        )}
      </g>
    </svg>
  )
}
