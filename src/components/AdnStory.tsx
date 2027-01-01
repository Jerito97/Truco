import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Adn, AdnVersus } from '../lib/adn'
import type { TitleView } from '../lib/adnTitles'
import type { SeasonPlace } from '../lib/podiums'
import { buildAdnScenes } from './AdnScenes'

const HOLD_MS = 250

// El ADN a pantalla completa, como una historia: las pantallas pasan solas,
// tocar avanza (o vuelve, del lado izquierdo) y mantener apretado la frena.
// Quien pidió menos movimiento en el celular las pasa a mano.
export function AdnStory({
  adn,
  title,
  playerId,
  name,
  self,
  viewerName,
  versus,
  places,
  onClose,
}: {
  adn: Adn
  title: TitleView
  playerId: string
  name: string
  self: boolean
  viewerName: string
  versus: AdnVersus | null
  places: SeasonPlace[]
  onClose: () => void
}) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [holding, setHolding] = useState(false)
  const pressedAt = useRef<number | null>(null)
  const root = useRef<HTMLDivElement>(null)

  const restart = useCallback(() => {
    setPaused(false)
    setIndex(0)
  }, [])
  const scenes = useMemo(
    () => buildAdnScenes({ adn, title, seed: playerId, name, self, viewerName, versus, places, onRestart: restart }),
    [adn, title, playerId, name, self, viewerName, versus, places, restart],
  )
  const last = scenes.length - 1
  const next = () => setIndex((i) => Math.min(last, i + 1))
  const back = () => setIndex((i) => Math.max(0, i - 1))

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    root.current?.focus()
    return () => {
      document.body.style.overflow = overflow
      before?.focus?.()
    }
  }, [])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowRight') next()
    else if (e.key === 'ArrowLeft') back()
    else if (e.key === ' ' && e.target === root.current) {
      e.preventDefault()
      setPaused((p) => !p)
    } else if (e.key === 'Tab') {
      // El foco no se escapa a la pantalla de atrás.
      const buttons = root.current?.querySelectorAll<HTMLElement>('button:not(:disabled)')
      if (!buttons?.length) return
      const edge = e.shiftKey ? buttons[0] : buttons[buttons.length - 1]
      if (document.activeElement === edge || (e.shiftKey && document.activeElement === root.current)) {
        e.preventDefault()
        ;(e.shiftKey ? buttons[buttons.length - 1] : buttons[0]).focus()
      }
    }
  }

  const onPointerDown = (e: PointerEvent) => {
    if ((e.target as Element).closest('button')) return
    pressedAt.current = e.timeStamp
    setHolding(true)
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (pressedAt.current === null) return
    const held = e.timeStamp - pressedAt.current
    release()
    if (held > HOLD_MS) return
    const box = e.currentTarget.getBoundingClientRect()
    if (e.clientX - box.left < box.width * 0.32) back()
    else next()
  }
  const release = () => {
    pressedAt.current = null
    setHolding(false)
  }

  const scene = scenes[index]
  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={self ? 'Tu ADN' : `El ADN de ${name}`}
      tabIndex={-1}
      className={`adn ${paused || holding ? 'adn-quieta' : ''}`}
      onKeyDown={onKeyDown}
    >
      <div
        className={`adn-stage adn-${scene.look}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={release}
        onPointerLeave={release}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div key={scene.id} className="adn-scene" aria-live="polite">
          {scene.content}
        </div>
        <div className="adn-bars" aria-hidden>
          {scenes.map((s, i) => (
            <i key={s.id}>
              {i < index || (i === index && i === last) ? (
                <b />
              ) : (
                i === index && <b className="adn-corre" style={{ animationDuration: `${s.seconds}s` }} onAnimationEnd={next} />
              )}
            </i>
          ))}
        </div>
        <div className="adn-controls">
          {index < last && (
            <button type="button" aria-label={paused ? 'Seguir' : 'Pausar'} onClick={() => setPaused((p) => !p)}>
              <svg viewBox="0 0 24 24">{paused ? <path d="M8 5l11 7-11 7z" fill="currentColor" /> : <path d="M8 5v14M16 5v14" />}</svg>
            </button>
          )}
          <button type="button" aria-label="Cerrar" onClick={onClose}>
            <svg viewBox="0 0 24 24">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
