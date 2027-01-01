import { FIRST_PLACE_PHRASES, type Phrase } from '../lib/adnPhrases'
import { eloText } from '../lib/eloText'
import { joinNames } from '../lib/joinNames'
import { firstPlaceYears, type SeasonPlace } from '../lib/podiums'
import { Big, Coin, type AdnScene } from './AdnPieces'

const TIMES = ['', '', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis']

export function seasonText(places: SeasonPlace[], self: boolean, phrase: string): string {
  const { podium, place } = places[0]
  const firsts = firstPlaceYears(places)
  const me = podium.top[place - 1]
  const gap = podium.top[0].elo - me.elo
  const ended = self ? 'Terminaste' : 'Terminó'
  const main =
    firsts.length > 1
      ? phrase
      : place === 1
        ? `${ended} arriba de todos, con ${eloText(me.elo)} de Elo. ${phrase}`
        : `${ended} en el podio, ${gap === 0 ? 'con el mismo Elo que el primer puesto' : `a ${gap} ${gap === 1 ? 'punto' : 'puntos'} del primer puesto`}.`
  // Las otras temporadas en las que también quedó en el podio.
  const rest = places.slice(Math.max(1, firsts.length))
  return rest.length > 0 ? `${main} En ${joinNames(rest.map((r) => `${r.podium.year}, ${r.place}°`))}.` : main
}

// Cómo terminó su mejor temporada. Primero va en dorado y con rayos; segundo y
// tercero, más tranquilo.
export function buildSeasonScene(
  places: SeasonPlace[],
  userId: string,
  { self, say }: { self: boolean; say: (slot: string, list: Phrase[]) => string },
): AdnScene | null {
  if (places.length === 0) return null
  const { podium, place } = places[0]
  const firsts = firstPlaceYears(places)
  return {
    id: 'temporada',
    look: place === 1 ? 'oro' : 'cuero',
    seconds: 7.5,
    content: (
      <>
        {place === 1 && <div className="adn-rayos" />}
        <p className="relative">{firsts.length > 1 ? `Temporadas ${joinNames(firsts.map(String))}` : `Temporada ${podium.year}`}</p>
        <Big lines={firsts.length > 1 ? [`${TIMES[firsts.length] ?? firsts.length} veces`, '1°'] : [`${place}° de ${podium.of}`]} max={firsts.length > 1 ? 104 : 120} />
        <p className="relative">{seasonText(places, self, say('temporada', FIRST_PLACE_PHRASES))}</p>
        <Steps podium={podium} userId={userId} />
      </>
    ),
  }
}

// El podio: segundo, primero y tercero, con los tres de esa temporada.
function Steps({ podium, userId }: { podium: SeasonPlace['podium']; userId: string }) {
  return (
    <div className="adn-aire adn-podio" aria-hidden>
      {[1, 0, 2].map((i) => {
        const p = podium.top[i]
        if (!p) return <div key={i} />
        return (
          <div key={i} className={`adn-escalon-${i + 1} ${p.userId === userId ? 'adn-hoy' : ''}`}>
            <Coin name={p.name} />
            <small>{p.name}</small>
            <span className="font-poster">{i + 1}°</span>
          </div>
        )
      })}
    </div>
  )
}
