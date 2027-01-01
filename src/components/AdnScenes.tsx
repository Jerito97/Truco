import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { GENES, helixColors, type Adn, type AdnComeback, type AdnVersus } from '../lib/adn'
import { generateAdnImageBlob } from '../lib/adnImage'
import { joinNames } from '../lib/joinNames'
import { buildProgressionSeries, evalProgressionAt, type ProgressionPoint } from '../lib/scoreProgression'
import { shareBlob } from '../lib/shareBlob'
import { placeMatchstick, TALLY_SEGMENTS, TALLY_SIZE } from '../lib/tally'
import { TARGET_SCORE } from '../types'
import { AdnHelix } from './AdnHelix'
import { ShareIcon } from './icons'

export interface AdnScene {
  id: string
  look: 'madera' | 'brasa' | 'oro' | 'laca' | 'papel'
  seconds: number
  content: ReactNode
}

// Solo entran las pantallas que tienen algo para contar: a quien nunca jugó
// pica-pica, o no tiene remontadas, esa no le aparece.
export function buildAdnScenes({
  adn,
  name,
  self,
  viewerName,
  versus,
  onRestart,
}: {
  adn: Adn
  name: string
  self: boolean
  viewerName: string
  versus: AdnVersus | null
  onRestart: () => void
}): AdnScene[] {
  const colors = helixColors(adn.mix)
  const gene = GENES[adn.top]
  const scenes: AdnScene[] = [
    {
      id: 'tapa',
      look: 'madera',
      seconds: 5,
      content: (
        <>
          <div className="adn-aire adn-tapa">
            <AdnHelix colors={colors} className="adn-fondo" />
          </div>
          <p>Lo que dicen {self ? 'tus' : 'sus'} {adn.played} partidos</p>
          <Big lines={self ? ['Tu ADN'] : ['ADN de', ...nameLines(name)]} max={self ? 130 : 92} />
        </>
      ),
    },
    {
      id: 'mesa',
      look: 'brasa',
      seconds: 7,
      content: (
        <>
          <p>{self ? 'Te sentaste' : 'Se sentó'} a la mesa</p>
          <Big lines={[String(adn.played), 'veces']} max={104} />
          <p>{hoursLine(adn)}</p>
          <Sticks count={adn.played} />
        </>
      ),
    },
  ]

  if (adn.partner) {
    const { name: partner, played, won } = adn.partner
    scenes.push({
      id: 'dupla',
      look: 'oro',
      seconds: 6.5,
      content: (
        <>
          <div className="adn-aire adn-monedas">
            <Coin name={name} />
            <Coin name={partner} />
          </div>
          <p>{self ? 'Tu' : 'Su'} mejor dupla</p>
          <Big lines={nameLines(partner)} max={140} />
          <p>
            Jugaron {played} en el mismo equipo y ganaron {won}. Ya ni se hacen señas: se miran.
          </p>
        </>
      ),
    })
  }

  if (adn.victim || adn.nemesis) {
    scenes.push({
      id: 'rivales',
      look: 'laca',
      seconds: 7.5,
      content: (
        <>
          {adn.victim && (
            <div className="adn-mitad">
              <p>{self ? 'Tu' : 'Su'} cliente</p>
              <Big lines={[adn.victim.name]} max={110} />
              <p>
                {self ? 'Le ganaste' : 'Le ganó'} {adn.victim.won} de {adn.victim.played}. Igual siempre pide revancha.
              </p>
            </div>
          )}
          {adn.victim && adn.nemesis && <hr />}
          {adn.nemesis && (
            <div className="adn-mitad">
              <p>{self ? 'Tu' : 'Su'} pesadilla</p>
              <Big lines={[adn.nemesis.name]} max={110} />
              <p>
                {self ? 'Perdiste' : 'Perdió'} {adn.nemesis.lost} de {adn.nemesis.played}. De esto mejor no hablar.
              </p>
            </div>
          )}
        </>
      ),
    })
  }

  if (adn.picaPica) {
    const { played, won, drawn, lost } = adn.picaPica
    const bars = [
      { label: self ? 'Ganaste' : 'Ganó', value: won, tone: 'oro' },
      { label: self ? 'Empataste' : 'Empató', value: drawn, tone: 'gris' },
      { label: self ? 'Perdiste' : 'Perdió', value: lost, tone: 'rojo' },
    ]
    const top = Math.max(won, drawn, lost)
    const ending =
      won > lost
        ? self
          ? 'De a uno, te agrandás.'
          : 'De a uno, se agranda.'
        : won === lost
          ? 'Ni para un lado ni para el otro.'
          : self
            ? 'Por suerte tenés equipo.'
            : 'Por suerte tiene equipo.'
    scenes.push({
      id: 'pica',
      look: 'brasa',
      seconds: 6.5,
      content: (
        <>
          <div className="adn-aire adn-columnas">
            {bars.map((b, i) => (
              <div key={b.label}>
                <span>
                  <i className={`adn-col-${b.tone}`} style={{ height: `${Math.max(2, (b.value / top) * 100)}%`, animationDelay: `${0.3 + i * 0.12}s` }} />
                </span>
                <b>{b.value}</b>
                <small>{b.label}</small>
              </div>
            ))}
          </div>
          <p>{self ? 'Lo tuyo' : 'Lo suyo'} en el pica-pica</p>
          <Big lines={['Mano', 'a mano']} max={88} />
          <p>
            {self ? 'Ganaste' : 'Ganó'} el pica-pica en {won} de {played} partidos. {ending}
          </p>
        </>
      ),
    })
  }

  if (adn.comeback) scenes.push({ id: 'remontada', look: 'papel', seconds: 7.5, content: <Comeback comeback={adn.comeback} self={self} /> })

  scenes.push(
    {
      id: 'mezcla',
      look: 'madera',
      seconds: 7.5,
      content: (
        <>
          <AdnHelix colors={colors} className="adn-costado" />
          <div className="adn-genes">
            <p>{self ? 'Lo tuyo es' : 'Lo suyo es'}</p>
            {adn.mix.map(({ gene: id, pct }, i) => (
              <div key={id} style={{ color: GENES[id].color, animationDelay: `${0.3 + i * 0.3}s` }}>
                <b className="font-poster">{pct}%</b>
                <span>{GENES[id].name}</span>
              </div>
            ))}
          </div>
        </>
      ),
    },
    {
      id: 'titulo',
      look: 'oro',
      seconds: 6.5,
      content: (
        <>
          <div className="adn-rayos" />
          <div className="adn-centro">
            <p>
              Después de {adn.played} partidos, queda claro quién {self ? 'sos' : `es ${name}`}
            </p>
            <Big lines={splitTitle(gene.title)} max={110} />
            <p className="font-semibold">{self ? gene.self : gene.other(name)}</p>
          </div>
        </>
      ),
    },
  )

  if (versus) {
    const { against, together } = versus
    const faced = against.won + against.lost > 0
    const facing =
      against.won > against.lost
        ? 'Ganás vos cuando juegan en contra.'
        : against.won < against.lost
          ? `Gana ${name} cuando juegan en contra.`
          : 'Cuando juegan en contra, están iguales.'
    const teamed = `en el mismo equipo ganaron ${together.won} de ${together.played}`
    const truce = faced && together.played >= 3 && together.won / together.played >= 0.6 ? ': quizás les convenga no pelearse' : ''
    scenes.push({
      id: 'versus',
      look: 'brasa',
      seconds: 7,
      content: (
        <>
          <div className="adn-aire adn-monedas adn-separadas">
            <Coin name={viewerName} />
            <span className="font-poster">y</span>
            <Coin name={name} />
          </div>
          <p>Vos y {name}</p>
          <Big lines={[faced ? `${against.won} a ${against.lost}` : `${together.won} de ${together.played}`]} max={140} />
          <p>
            {faced ? facing : 'Nunca se enfrentaron.'}
            {together.played > 0 && ` Y ${teamed}${truce}.`}
          </p>
        </>
      ),
    })
  }

  scenes.push({
    id: 'compartir',
    look: 'madera',
    seconds: 0,
    content: <ShareScene adn={adn} name={name} self={self} onRestart={onRestart} />,
  })
  return scenes
}

export function hoursLine({ seconds, secondsEstimated }: Pick<Adn, 'seconds' | 'secondsEstimated'>): string {
  const hours = secondsEstimated ? Math.round(seconds / 3600) : Math.floor(seconds / 3600)
  if (hours < 1) return 'Y siempre hay lugar para una más.'
  const total = hours === 1 ? 'Es 1 hora de truco.' : `Son ${secondsEstimated ? 'unas ' : ''}${hours} horas de truco.`
  if (hours < 3) return `${total} Recién empieza la noche.`
  if (hours < 24) return `${total} Como ver ${Math.floor(hours / 1.5)} partidos de fútbol enteros.`
  return `${total} ${daysText(hours)} sin levantarse de la mesa.`
}

// Al medio día más cercano, diciendo si se queda corto o se pasa: 45 horas son
// "casi 2 días enteros", no uno.
function daysText(hours: number): string {
  const halves = Math.round(hours / 12)
  const days = Math.floor(halves / 2)
  const count = days === 1 ? 'un día' : `${days} días`
  const text = halves % 2 === 1 ? `${count} y medio` : `${count} ${days === 1 ? 'entero' : 'enteros'}`
  const diff = hours - halves * 12
  const full = diff === 0 ? text : `${diff < 0 ? 'casi' : 'más de'} ${text}`
  return full[0].toUpperCase() + full.slice(1)
}

// Los nombres largos con espacio van en dos renglones, para que no queden
// diminutos.
export function nameLines(name: string): string[] {
  const words = name.trim().split(/\s+/)
  if (name.length <= 10 || words.length < 2) return [name]
  const cut = Math.ceil(words.length / 2)
  return [words.slice(0, cut).join(' '), words.slice(cut).join(' ')]
}

function splitTitle(title: string): string[] {
  const words = title.split(' ')
  return words.length < 2 ? [title] : [words.slice(0, -1).join(' '), words[words.length - 1]]
}

// Letra gigante: cada renglón se achica lo que haga falta para entrar a lo
// ancho, y todos un poco en celulares petisos.
function Big({ lines, max }: { lines: string[]; max: number }) {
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

function Coin({ name }: { name: string }) {
  return (
    <div className="adn-moneda" aria-hidden>
      <span className="font-poster">{[...name.trim()][0]?.toUpperCase() ?? '?'}</span>
    </div>
  )
}

// Un fósforo por partido, de a cinco como en el marcador.
const MAX_STICKS = 300

function Sticks({ count }: { count: number }) {
  const shown = Math.min(count, MAX_STICKS)
  const groups = Math.ceil(shown / 5)
  const columns = groups <= 9 ? 3 : groups <= 20 ? 4 : groups <= 42 ? 6 : 8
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

// Lo que ocupa "Acá perdían 22 a 14" en el gráfico.
const LABEL_WIDTH = 158

function Comeback({ comeback, self }: { comeback: AdnComeback; self: boolean }) {
  const { match: m, side, mine, theirs, atSeconds } = comeback
  const rivalSide = side === 'A' ? 'B' : 'A'
  const alone = (side === 'A' ? m.team_a_player_ids : m.team_b_player_ids).length === 1
  const rivals = joinNames(side === 'A' ? m.team_b_player_names : m.team_a_player_names)
  const [final, rivalFinal] = side === 'A' ? [m.score_a, m.score_b] : [m.score_b, m.score_a]
  // En un 1 contra 1 perdía solo; si no, el equipo.
  const was = alone ? (self ? 'perdías' : 'perdía') : 'perdían'
  const won = alone ? (self ? 'Ganaste' : 'Ganó') : 'Ganaron'

  const width = 342
  const height = 230
  const duration = Math.max(1, m.duration_seconds ?? 0, ...m.score_events.map((e) => e.atSeconds))
  const x = (t: number) => (t / duration) * width
  const y = (v: number) => height - 8 - (v / TARGET_SCORE) * (height - 24)
  // La línea sube en diagonal de un punto al siguiente, pero en el peor momento
  // todavía no había sumado el que viene: sin ese punto, la marca queda en el aire.
  const ours = buildProgressionSeries(m.score_events, side, duration)
  const after = ours.findIndex((p) => p.v > mine)
  ours.splice(after === -1 ? ours.length : after, 0, { t: atSeconds, v: mine })
  const path = (points: ProgressionPoint[]) => points.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  // El cartel va abajo del punto, corrido para que entre. La línea solo sube:
  // estando abajo de donde empieza el cartel, no lo pisa en ningún lado.
  const labelX = Math.min(x(atSeconds) + 12, width - LABEL_WIDTH)
  const labelY = Math.min(y(0) - 8, Math.max(y(mine) + 27, y(evalProgressionAt(ours, (Math.max(0, labelX) / width) * duration)) + 22))

  return (
    <>
      <p>El partido que todavía {self ? 'contás' : 'cuenta'}</p>
      <Big lines={[`Del ${mine}`, `al ${final}`]} max={92} />
      <p>
        {was[0].toUpperCase() + was.slice(1)} {theirs} a {mine} contra {rivals}. {won} {final} a {rivalFinal}.
      </p>
      <div className="adn-aire adn-grafico">
        <svg viewBox={`-8 0 ${width + 16} ${height}`} aria-hidden>
          {[0, 15, 30].map((v) => (
            <g key={v}>
              <path d={`M0 ${y(v)}H${width}`} stroke="#3a2209" strokeOpacity="0.22" strokeDasharray="3 5" />
              {v > 0 && (
                <text x="0" y={y(v) - 5} className="adn-eje">
                  {v}
                </text>
              )}
            </g>
          ))}
          <polyline points={path(buildProgressionSeries(m.score_events, rivalSide, duration))} stroke="#a5302a" strokeWidth="4.5" />
          <polyline points={path(ours)} stroke="#b07d12" strokeWidth="6.5" />
          <circle cx={x(atSeconds)} cy={y(mine)} r="8" fill="#fdf6e6" stroke="#b07d12" strokeWidth="4.5" />
          <text x={labelX} y={labelY}>
            Acá {was} {theirs} a {mine}
          </text>
        </svg>
      </div>
    </>
  )
}

function ShareScene({ adn, name, self, onRestart }: { adn: Adn; name: string; self: boolean; onRestart: () => void }) {
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null)
  const [failed, setFailed] = useState(false)

  // Se arma al llegar y no al tocar: iOS no abre el menú de compartir si pasa
  // mucho entre el toque y el pedido.
  useEffect(() => {
    let url: string | null = null
    let alive = true
    generateAdnImageBlob(adn, name)
      .catch(() => null)
      .then((blob) => {
        if (!alive) return
        if (!blob) {
          setFailed(true)
          return
        }
        url = URL.createObjectURL(blob)
        setImage({ blob, url })
      })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [adn, name])

  const title = GENES[adn.top].title
  const share = async () => {
    if (!image) return
    const text = self ? `Mi ADN de truco: ${title}` : `El ADN de truco de ${name}: ${title}`
    // Si cancela el menú, se queda acá.
    await shareBlob(image.blob, 'osobuco-adn.jpg', text).catch(() => undefined)
  }

  return (
    <>
      <div className="adn-aire adn-imagen">
        {image && <img src={image.url} alt={`${name}: ${title}`} />}
        {failed && <p>No se pudo armar la imagen.</p>}
      </div>
      <button type="button" onClick={share} disabled={!image} className="btn-laca w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold disabled:opacity-50">
        <ShareIcon className="w-4 h-4" />
        Compartir
      </button>
      <button type="button" onClick={onRestart} className="self-center px-4 py-2 font-bold text-sm" style={{ color: 'var(--color-ember-500)' }}>
        Ver de nuevo
      </button>
    </>
  )
}
