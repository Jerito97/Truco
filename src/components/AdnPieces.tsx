import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { placeMatchstick, TALLY_SEGMENTS, TALLY_SIZE } from '../lib/tally'

// Lo que comparten las pantallas del ADN.

export interface AdnScene {
  id: string
  look: 'madera' | 'brasa' | 'oro' | 'laca' | 'papel' | 'cuero'
  seconds: number
  content: ReactNode
}

// Letra gigante: cada renglón se achica lo que haga falta para entrar a lo
// ancho, y todos un poco en celulares petisos.
export function Big({ lines, max }: { lines: string[]; max: number }) {
  const box = useRef<HTMLHeadingElement>(null)
  const text = lines.join('\n')
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    let alive = true
    const fit = () => {
      if (!alive) return
      const limit = max * Math.min(1, window.innerHeight / 800)
      for (const span of el.querySelectorAll('span')) {
        span.style.fontSize = '100px'
        const width = span.offsetWidth
        span.style.fontSize = `${width > 0 ? Math.min(limit, (98 * el.clientWidth) / width) : limit}px`
      }
    }
    fit()
    void document.fonts?.ready.then(fit)
    window.addEventListener('resize', fit)
    return () => {
      alive = false
      window.removeEventListener('resize', fit)
    }
  }, [text, max])
  return (
    <h2 ref={box} className="font-poster adn-grande" aria-label={lines.join(' ')}>
      {lines.map((line, i) => (
        <span key={i}>{line}</span>
      ))}
    </h2>
  )
}

export function Coin({ name }: { name: string }) {
  return (
    <div className="adn-moneda" aria-hidden>
      <span className="font-poster">{[...name.trim()][0]?.toUpperCase() ?? '?'}</span>
    </div>
  )
}

// Un fósforo por partido, de a cinco como en el marcador.
const MAX_STICKS = 300

// `columns` fija la grilla: dos bandejas al lado quedan con los fósforos del
// mismo tamaño aunque tengan distinta cantidad.
export function Sticks({ count, columns: fixed }: { count: number; columns?: number }) {
  const shown = Math.min(count, MAX_STICKS)
  const groups = Math.ceil(shown / 5)
  const columns = fixed ?? (groups <= 2 ? groups : groups <= 9 ? 3 : groups <= 20 ? 4 : groups <= 42 ? 6 : 8)
  return (
    <div className="bandeja adn-aire adn-fosforos">
      <svg viewBox={`0 0 ${columns * TALLY_SIZE} ${Math.ceil(groups / columns) * TALLY_SIZE}`} aria-hidden>
        {Array.from({ length: shown }, (_, i) => {
          const group = Math.floor(i / 5)
          const { cx, cy, length, width, angleDeg } = placeMatchstick(TALLY_SEGMENTS[i % 5])
          const x = (group % columns) * TALLY_SIZE + cx
          const y = Math.floor(group / columns) * TALLY_SIZE + cy
          return (
            <image
              key={i}
              href="/matchstick.webp"
              x={x - width / 2}
              y={y - length / 2}
              width={width}
              height={length}
              transform={`rotate(${angleDeg} ${x} ${y})`}
              preserveAspectRatio="none"
              style={{ animationDelay: `${0.3 + (i / shown) * 1.6}s` }}
            />
          )
        })}
      </svg>
    </div>
  )
}
