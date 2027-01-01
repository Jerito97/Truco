import type { ReactNode } from 'react'
import type { AdnOwn } from '../lib/adn'
import type { Phrase } from '../lib/adnPhrases'
import { joinNames } from '../lib/joinNames'
import { Big, Coin, Sticks, type AdnScene } from './AdnPieces'

const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos']

export function longText(minutes: number): { hours: string; rest: string } {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return { hours: `${h} ${h === 1 ? 'hora' : 'horas'}`, rest: m > 0 ? String(m) : '' }
}

interface Parts {
  lead: string
  lines: string[]
  text: string
  art: ReactNode
}

function parts(own: AdnOwn, self: boolean, say: (slot: string, list: Phrase[]) => string): Parts {
  switch (own.kind) {
    case 'racha':
      return {
        lead: self ? 'Tu mejor racha' : 'Su mejor racha',
        lines: [String(own.count), 'al hilo'],
        text: `${self ? 'Ganaste' : 'Ganó'} ${own.count} partidos seguidos. ${say('racha', [
          'Nadie se quería sentar enfrente.',
          ['Ese día no te podían ni saludar.', 'Ese día no le podían ni saludar.'],
          'Después hubo que bajar a la tierra.',
        ])}`,
        art: <Sticks count={own.count} />,
      }
    case 'dia': {
      const day = DAYS[own.day]
      return {
        lead: self ? 'Tu día' : 'Su día',
        lines: ['Los', day],
        text: `${self ? 'Ganaste' : 'Ganó'} ${own.won[own.day]} de ${own.played[own.day]} jugando los ${day}. ${say('dia', [
          ['El resto de la semana, sos mortal.', 'El resto de la semana, es mortal.'],
          'Que alguien lo anote en el calendario.',
          ['Si te invitan ese día, decí que sí.', 'Ese día, mejor jugar de su lado.'],
        ])}`,
        art: <Week own={own} />,
      }
    }
    case 'largo': {
      const { hours, rest } = longText(own.minutes)
      return {
        lead: self ? 'Tu partido más largo' : 'Su partido más largo',
        lines: rest ? [hours, rest] : [hours],
        text: `Contra ${joinNames(own.rivals)}. ${
          own.won
            ? say('largo', ['Por lo menos ganaron.', 'Ganaron por cansancio.', 'Valió la pena: ganaron.'])
            : say('largo', ['Y encima perdieron.', 'Tanto para perder.', 'Perdieron, pero cenaron.'])
        }`,
        art: <Clock minutes={own.minutes} />,
      }
    }
    case 'goleada':
      return {
        lead: self ? 'Tu paliza más grande' : 'Su paliza más grande',
        lines: [`${own.mine} a ${own.theirs}`],
        text: `Contra ${joinNames(own.rivals)}. ${say('goleada', [
          'Todavía están buscando las cartas.',
          'No hubo revancha: hubo silencio.',
          'Ni a las buenas llegaron.',
        ])}`,
        art: (
          <div className="adn-aire adn-dos">
            <Sticks count={own.mine} columns={2} />
            <Sticks count={own.theirs} columns={2} />
          </div>
        ),
      }
    case 'gente':
      return {
        lead: self ? 'Compartiste equipo con' : 'Compartió equipo con',
        lines: [String(own.names.length), 'personas'],
        text: say('gente', [
          ['Con vos no hace falta elegir equipo.', 'No le hace falta elegir equipo.'],
          ['Te da igual con quién: la cosa es jugar.', 'Le da igual con quién: la cosa es jugar.'],
          'Si falta uno, ya saben a quién llamar.',
        ]),
        art: (
          <div className="adn-aire adn-gente">
            {own.names.slice(0, 12).map((name, i) => (
              <Coin key={i} name={name} />
            ))}
          </div>
        ),
      }
  }
}

export function buildOwnScene(own: AdnOwn, { self, say }: { self: boolean; say: (slot: string, list: Phrase[]) => string }, index = 0): AdnScene {
  const { lead, lines, text, art } = parts(own, self, say)
  return {
    id: `propia-${index}`,
    look: 'cuero',
    seconds: 7,
    content: (
      <>
        <p>{lead}</p>
        <Big lines={lines} max={104} />
        <p>{text}</p>
        {art}
      </>
    ),
  }
}

// Partidos por día; lo dorado son los ganados.
function Week({ own }: { own: Extract<AdnOwn, { kind: 'dia' }> }) {
  const top = Math.max(...own.played)
  return (
    <div className="adn-aire adn-semana" aria-hidden>
      {own.played.map((n, i) => (
        <div key={i} className={i === own.day ? 'adn-hoy' : ''}>
          <span>
            <i style={{ height: `${Math.max(2, (n / top) * 100)}%`, animationDelay: `${0.3 + i * 0.07}s` }}>
              <b style={{ height: n > 0 ? `${(own.won[i] / n) * 100}%` : 0 }} />
            </i>
          </span>
          <small>{DAYS[i][0].toUpperCase()}</small>
        </div>
      ))}
    </div>
  )
}

// Un reloj con la vuelta (o las vueltas) que dio la aguja grande.
function Clock({ minutes }: { minutes: number }) {
  const turn = (m: number) => ((m % 60) / 60) * 2 * Math.PI
  const at = (angle: number, r: number) => `${(100 + Math.sin(angle) * r).toFixed(1)} ${(100 - Math.cos(angle) * r).toFixed(1)}`
  const laps = Math.floor(minutes / 60)
  const rest = turn(minutes)
  const ring = (i: number) => 84 - i * 11
  return (
    <div className="adn-aire adn-reloj" aria-hidden>
      <svg viewBox="0 0 200 200">
        <circle cx="100" cy="100" r="96" fill="rgba(0,0,0,.35)" stroke="#d2a02c" strokeWidth="5" />
        {Array.from({ length: laps }, (_, i) => (
          <circle key={i} cx="100" cy="100" r={ring(i)} stroke="#f0cb62" strokeWidth="7" />
        ))}
        {minutes % 60 > 0 && (
          <path d={`M${at(0, ring(laps))}A${ring(laps)} ${ring(laps)} 0 ${rest > Math.PI ? 1 : 0} 1 ${at(rest, ring(laps))}`} stroke="#ef6a5a" strokeWidth="7" strokeLinecap="round" />
        )}
        <path d={`M100 100L${at(rest, 34)}`} stroke="#fdf6e6" strokeWidth="5" strokeLinecap="round" />
        <circle cx="100" cy="100" r="6" fill="#fdf6e6" />
      </svg>
    </div>
  )
}
