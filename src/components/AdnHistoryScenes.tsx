import { INITIAL_ELO } from '../../api/_lib/elo'
import { seasonYearOf } from '../../api/_lib/seasonYear'
import type { AdnFirst, AdnPeak, AdnScores } from '../lib/adn'
import { firstPhrases, losePhrases, winPhrases, type Phrase } from '../lib/adnPhrases'
import { joinNames } from '../lib/joinNames'
import { Big, Coin, type AdnScene } from './AdnPieces'

// Las pantallas que cuentan la historia: cómo empezó, cómo gana y pierde, y
// hasta dónde llegó.

interface Voice {
  self: boolean
  say: (slot: string, list: Phrase[]) => string
}

const dayText = (date: string) =>
  new Date(date).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' })

const YEAR_MS = 365 * 24 * 3600 * 1000

// Con el año solo si pasó más de uno: si no, se entiende.
function fullDayText(date: string): string {
  return Date.now() - Date.parse(date) > YEAR_MS ? `${dayText(date)} de ${seasonYearOf(date)}` : dayText(date)
}

const eloText = (elo: number) => String(elo).replace(/\B(?=(\d{3})+$)/g, '.')

export function buildFirstScene(first: AdnFirst, name: string, { self, say }: Voice): AdnScene {
  const { partners, rivals, won, mine, theirs } = first
  const [day, ...rest] = fullDayText(first.playedAt).split(' de ')
  const alone = partners.length === 0
  const verb = alone ? (won ? (self ? 'Ganaste' : 'Ganó') : self ? 'Perdiste' : 'Perdió') : won ? 'Ganaron' : 'Perdieron'
  const who = alone ? `Contra ${joinNames(rivals)}.` : `Con ${joinNames(partners)}, contra ${joinNames(rivals)}.`
  return {
    id: 'inicio',
    look: 'papel',
    seconds: 7,
    content: (
      <>
        <p>Todo empezó el</p>
        <Big lines={[`${day} de`, rest.join(' de ')]} max={92} />
        <p>
          {who} {verb} {Math.max(mine, theirs)} a {Math.min(mine, theirs)}. {say('inicio', firstPhrases(won))}
        </p>
        <div className="adn-aire adn-equipos" aria-hidden>
          <Team names={[name, ...partners]} />
          <span>contra</span>
          <Team names={rivals} />
        </div>
      </>
    ),
  }
}

function Team({ names }: { names: string[] }) {
  return (
    <div>
      {names.map((name, i) => (
        <div key={i}>
          <Coin name={name} />
          <small>{name}</small>
        </div>
      ))}
    </div>
  )
}

export function buildScoresScene(scores: AdnScores, { self, say }: Voice): AdnScene | null {
  const { won, lost } = scores
  if (!won && !lost) return null
  return {
    id: 'resultados',
    look: 'madera',
    seconds: 7,
    content: (
      <>
        {won && (
          <div className="adn-mitad">
            <p>{self ? 'Cuando ganás' : 'Cuando gana'}, en promedio</p>
            <Big lines={[`${won.mine} a ${won.theirs}`]} max={110} />
            <p>{say('gana', winPhrases(won.theirs))}</p>
          </div>
        )}
        {won && lost && <hr />}
        {lost && (
          <div className="adn-mitad">
            <p>{self ? 'Cuando perdés' : 'Cuando pierde'}, en promedio</p>
            <Big lines={[`${lost.mine} a ${lost.theirs}`]} max={110} />
            <p>{say('pierde', losePhrases(lost.mine))}</p>
          </div>
        )}
      </>
    ),
  }
}

export function peakText(peak: AdnPeak, self: boolean): string {
  const atTheTop = peak.peakIndex === peak.curve.length - 1
  const when = `Fue el ${fullDayText(peak.playedAt)}${peak.won ? `, después de ganarle a ${joinNames(peak.rivals)}` : ''}.`
  if (peak.current) return atTheTop ? `${when} Y es ahora mismo.` : `${when} Hoy ${self ? 'tenés' : 'tiene'} ${eloText(peak.last)}.`
  const ended = self ? 'Terminaste' : 'Terminó'
  return atTheTop ? `${when} ${ended} la temporada ${peak.season} ahí arriba.` : `${when} ${ended} la temporada ${peak.season} con ${eloText(peak.last)}.`
}

export function buildPeakScene(peak: AdnPeak, { self }: Pick<Voice, 'self'>): AdnScene {
  return {
    id: 'momento',
    look: 'brasa',
    seconds: 7.5,
    content: (
      <>
        <p>{self ? 'Tu' : 'Su'} Elo más alto</p>
        <Big lines={[eloText(peak.elo)]} max={140} />
        <p>{peakText(peak, self)}</p>
        <Curve peak={peak} />
      </>
    ),
  }
}

// El Elo partido a partido, con el punto más alto marcado.
function Curve({ peak }: { peak: AdnPeak }) {
  const width = 342
  const height = 230
  const low = Math.min(INITIAL_ELO, ...peak.curve)
  const high = Math.max(...peak.curve)
  const x = (i: number) => (i / (peak.curve.length - 1)) * width
  const y = (v: number) => height - 20 - ((v - low) / (high - low)) * (height - 40)
  return (
    <div className="adn-aire adn-grafico">
      <svg viewBox={`-12 0 ${width + 24} ${height}`} aria-hidden>
        <path d={`M0 ${y(INITIAL_ELO)}H${width}`} stroke="#f5e8cc" strokeOpacity="0.35" strokeDasharray="3 5" />
        <polyline points={peak.curve.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} stroke="#f0cb62" strokeWidth="5" />
        <circle cx={x(peak.peakIndex)} cy={y(peak.elo)} r="9" fill="#fdf6e6" stroke="#ef6a5a" strokeWidth="5" />
      </svg>
    </div>
  )
}
