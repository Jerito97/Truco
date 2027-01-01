import { useMemo, useState } from 'react'
import type { FinishedMatch, User } from '../types'
import { ADN_MIN_MATCHES, computeVersus, helixColors, type Adn } from '../lib/adn'
import type { TitleView } from '../lib/adnTitles'
import { joinNames } from '../lib/joinNames'
import { firstPlaceYears, seasonPlaces } from '../lib/podiums'
import { usePodiums } from '../state/usePodiums'
import { AdnHelix } from './AdnHelix'
import { AdnStory } from './AdnStory'
import { TallyGroup } from './MatchstickGroup'

// La tarjeta del perfil que abre el ADN. La ve cualquiera que entre, no solo
// el dueño: si mira otra persona, habla del dueño y suma "vos y tal".
export function AdnCard({
  player,
  viewer,
  matches,
  adn,
  title: titleGiven,
}: {
  player: User
  viewer: User
  matches: FinishedMatch[]
  adn: Adn | null
  title: TitleView | null
}) {
  const [open, setOpen] = useState(false)
  const self = player.id === viewer.id
  const colors = useMemo(() => (adn ? helixColors(adn.mix) : null), [adn])
  const versus = useMemo(() => (self ? null : computeVersus(matches, player.id, viewer.id)), [self, matches, player.id, viewer.id])
  const podiums = usePodiums(viewer.id)
  const places = useMemo(() => seasonPlaces(podiums ?? [], player.id), [podiums, player.id])
  const firsts = firstPlaceYears(places)
  const missing = ADN_MIN_MATCHES - matches.length
  const title = self ? 'Tu ADN' : `El ADN de ${player.name}`

  return (
    <div className="panel adn-card rounded-2xl">
      <AdnHelix colors={colors} />
      <div className="relative">
        <h3 className="font-poster text-2xl leading-tight break-words" style={{ color: 'var(--color-paper-50)' }}>
          {title}
        </h3>
        {firsts.length > 0 && <p className="adn-primero">1° en {joinNames(firsts.map(String))}</p>}
        {adn ? (
          <>
            <p className="text-sm opacity-75 mt-2">
              {self ? `Cómo jugás al truco, según tus ${adn.played} partidos.` : `Cómo juega al truco, según sus ${adn.played} partidos.`}
            </p>
            <button type="button" onClick={() => setOpen(true)} className="btn-laca mt-4 px-5 py-2.5 rounded-xl font-bold text-sm">
              Descubrirlo
            </button>
          </>
        ) : (
          <>
            <p className="text-sm opacity-75 mt-2">
              {self ? 'Te' : 'Le'} {missing === 1 ? 'falta 1 partido' : `faltan ${missing} partidos`} para descubrir cómo{' '}
              {self ? 'jugás' : 'juega'} al truco.
            </p>
            <div className="w-14 h-14 mt-3 -ml-2">
              <TallyGroup count={matches.length} />
            </div>
          </>
        )}
      </div>
      {open && adn && titleGiven && <AdnStory adn={adn} title={titleGiven} playerId={player.id} name={player.name} self={self} viewerName={viewer.name} versus={versus} places={places} onClose={() => setOpen(false)} />}
    </div>
  )
}
