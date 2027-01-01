import { useEffect, useState } from 'react'
import { GENES, helixColors, type Adn, type AdnComeback, type AdnVersus } from '../lib/adn'
import {
  COMEBACK_PHRASES,
  DAYS_PHRASES,
  GENE_PHRASES,
  hash,
  HOURS_PHRASES,
  nemesisPhrases,
  partnerPhrases,
  picaPhrases,
  pickPhrase,
  VERDICT_PHRASES,
  victimPhrases,
  type Phrase,
} from '../lib/adnPhrases'
import { generateAdnImageBlob } from '../lib/adnImage'
import { joinNames } from '../lib/joinNames'
import { buildProgressionSeries, evalProgressionAt, type ProgressionPoint } from '../lib/scoreProgression'
import { shareBlob } from '../lib/shareBlob'
import { TARGET_SCORE } from '../types'
import { AdnHelix } from './AdnHelix'
import type { SeasonPlace } from '../lib/podiums'
import { buildOwnScene } from './AdnOwnScene'
import { buildFirstScene, buildPeakScene, buildScoresScene } from './AdnHistoryScenes'
import { Big, Coin, Sticks, type AdnScene } from './AdnPieces'
import { buildSeasonScene } from './AdnSeasonScene'
import { ShareIcon } from './icons'

// Solo entran las pantallas que tienen algo para contar: a quien nunca jugó
// pica-pica, o no tiene remontadas, esa no le aparece.
export function buildAdnScenes({
  adn,
  seed,
  name,
  self,
  viewerName,
  versus,
  places,
  onRestart,
}: {
  adn: Adn
  // Elige qué frase le toca a cada uno: el id del dueño del perfil.
  seed: string
  name: string
  self: boolean
  viewerName: string
  versus: AdnVersus | null
  places: SeasonPlace[]
  onRestart: () => void
}): AdnScene[] {
  const colors = helixColors(adn.mix)
  const gene = GENES[adn.top]
  const say = (slot: string, list: Phrase[]) => pickPhrase(list, seed, slot, self)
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
    buildFirstScene(adn.first, name, { self, say }),
    {
      id: 'mesa',
      look: 'brasa',
      seconds: 7,
      content: (
        <>
          <p>{self ? 'Te sentaste' : 'Se sentó'} a la mesa</p>
          <Big lines={[String(adn.played), 'veces']} max={104} />
          <p>{hoursLine(adn, seed)}</p>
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
            Jugaron {played} en el mismo equipo y ganaron {won}. {say('dupla', partnerPhrases(won, played))}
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
                {self ? 'Le ganaste' : 'Le ganó'} {adn.victim.won} de {adn.victim.played}. {say('cliente', victimPhrases(adn.victim.won, adn.victim.played))}
              </p>
            </div>
          )}
          {adn.victim && adn.nemesis && <hr />}
          {adn.nemesis && (
            <div className="adn-mitad">
              <p>{self ? 'Tu' : 'Su'} pesadilla</p>
              <Big lines={[adn.nemesis.name]} max={110} />
              <p>
                {self ? 'Perdiste' : 'Perdió'} {adn.nemesis.lost} de {adn.nemesis.played}. {say('pesadilla', nemesisPhrases(adn.nemesis.lost, adn.nemesis.played))}
              </p>
            </div>
          )}
        </>
      ),
    })
  }

  const scores = buildScoresScene(adn.scores, { self, say })
  if (scores) scenes.push(scores)

  if (adn.picaPica) {
    const { played, won, drawn, lost } = adn.picaPica
    const bars = [
      { label: self ? 'Ganaste' : 'Ganó', value: won, tone: 'oro' },
      { label: self ? 'Empataste' : 'Empató', value: drawn, tone: 'gris' },
      { label: self ? 'Perdiste' : 'Perdió', value: lost, tone: 'rojo' },
    ]
    const top = Math.max(won, drawn, lost)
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
            {self ? 'Ganaste' : 'Ganó'} el pica-pica en {won} de {played} partidos. {say('pica', picaPhrases(won, lost))}
          </p>
        </>
      ),
    })
  }

  const [own, secondOwn] = adn.own.map((o, i) => buildOwnScene(o, { self, say }, i))
  if (own) scenes.push(own)

  if (adn.comeback) scenes.push({ id: 'remontada', look: 'papel', seconds: 7.5, content: <Comeback comeback={adn.comeback} self={self} lead={say('remontada', COMEBACK_PHRASES)} /> })

  if (secondOwn) scenes.push(secondOwn)
  if (adn.peak) scenes.push(buildPeakScene(adn.peak, { self }))
  const season = buildSeasonScene(places, seed, { self, say })
  if (season) scenes.push(season)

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
              {say('veredicto', VERDICT_PHRASES.map((phrase) => phrase(adn.played, name)))}
            </p>
            <Big lines={splitTitle(gene.title)} max={110} />
            <p className="font-semibold">{say('titulo', GENE_PHRASES[adn.top](name))}</p>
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

export function hoursLine({ seconds, secondsEstimated }: Pick<Adn, 'seconds' | 'secondsEstimated'>, seed: string): string {
  const hours = secondsEstimated ? Math.round(seconds / 3600) : Math.floor(seconds / 3600)
  if (hours < 1) return 'Y siempre hay lugar para una más.'
  const total = hours === 1 ? 'Es 1 hora de truco.' : `Son ${secondsEstimated ? 'unas ' : ''}${hours} horas de truco.`
  if (hours < 3) return `${total} Recién empieza la noche.`
  const turn = hash(`horas:${seed}`)
  if (hours < 24) return `${total} ${HOURS_PHRASES[turn % HOURS_PHRASES.length](hours)}`
  return `${total} ${DAYS_PHRASES[turn % DAYS_PHRASES.length](daysText(hours))}`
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

// Lo que ocupa "Acá perdían 22 a 14" en el gráfico.
const LABEL_WIDTH = 158

function Comeback({ comeback, self, lead }: { comeback: AdnComeback; self: boolean; lead: string }) {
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
  const y = (v: number) => height - 26 - (v / TARGET_SCORE) * (height - 42)
  // La línea sube en diagonal de un punto al siguiente, pero en el peor momento
  // todavía no había sumado el que viene: sin ese punto, la marca queda en el aire.
  const ours = buildProgressionSeries(m.score_events, side, duration)
  const after = ours.findIndex((p) => p.v > mine)
  ours.splice(after === -1 ? ours.length : after, 0, { t: atSeconds, v: mine })
  const path = (points: ProgressionPoint[]) => points.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  // El cartel va abajo del punto, corrido para que entre. La línea solo sube:
  // estando abajo de donde empieza el cartel, no lo pisa en ningún lado.
  const labelX = Math.min(x(atSeconds) + 12, width - LABEL_WIDTH)
  // Si iban muy abajo no entra arriba del eje, y va debajo.
  const under = Math.max(y(mine) + 27, y(evalProgressionAt(ours, (Math.max(0, labelX) / width) * duration)) + 22)
  const labelY = under > y(0) - 8 ? y(0) + 20 : under

  return (
    <>
      <p>{lead}</p>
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
