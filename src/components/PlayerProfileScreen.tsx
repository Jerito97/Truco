import { useMemo } from 'react'
import type { User } from '../types'
import { useMatches } from '../state/useMatches'
import { useStreaks } from '../state/useStreaks'
import { buildEloEvolution, currentSeasonMatches } from '../lib/eloEvolution'
import { computeAdn } from '../lib/adn'
import { titleView } from '../lib/adnTitles'
import { useAdnTitle } from '../state/useAdnTitle'
import { AdnCard } from './AdnCard'
import {
  computePicaPicaMatchRecord,
  computePicaPicaMatchRecordFromDuels,
  computePicaPicaPointDiff,
  computeRivalStats,
  filterPicaPicaDuelsAgainst,
  headToHeadRecord,
  listPicaPicaDuels,
  PlayerStatBlocks,
  TierTag,
} from './PlayerStats'
import { PlayerCoin } from './PlayerCoin'
import { useScrollToTop } from '../state/useScrollToTop'
import { ScreenHeader } from './ScreenHeader'

const LOST_COLOR = '#ef8a7e'

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}

// Cara a cara entre quien está mirando y el perfil que abrió: reusa el mismo
// filtro "player + against" de /api/matches que ya usa el buscador de
// Historial, solo que acá siempre es "vos vs esta persona". El pica-pica
// entre ambos sale de esos mismos partidos (un duelo de pica-pica siempre es
// entre dos jugadores de equipos contrarios, así que no puede haber pasado
// en ningún otro partido que no esté ya en esta lista).
function HeadToHeadCard({ currentUser, player }: { currentUser: User; player: User }) {
  const { matches } = useMatches(currentUser.id, 0, 'all', player.id, currentUser.id)
  const picaPicaDuels = useMemo(
    () => (matches ? filterPicaPicaDuelsAgainst(listPicaPicaDuels(matches, currentUser.id), player.id, player.name) : null),
    [matches, currentUser.id, player.id, player.name],
  )

  if (matches === null) return null
  if (matches.length === 0) {
    return (
      <div className="panel rounded-2xl p-4 text-center">
        <p className="text-sm opacity-60">Todavía no jugaron uno contra el otro.</p>
      </div>
    )
  }

  const record = headToHeadRecord(matches, currentUser.id)
  // El récord de pica-pica se muestra a nivel PARTIDO (si jugaron pica-pica
  // más de una vez en el mismo partido, el neto de esos duelos decide un
  // solo resultado — "jugamos pica-pica en 3 partidos"), no duelo por duelo.
  const picaPicaMatchRecord = picaPicaDuels ? computePicaPicaMatchRecordFromDuels(picaPicaDuels) : null
  const picaPicaDiff = picaPicaDuels ? computePicaPicaPointDiff(picaPicaDuels) : 0

  return (
    <div
      className="panel rounded-2xl p-4 text-center space-y-1"
    >
      <p className="text-sm opacity-70">Vos vs {player.name}</p>
      <p className="font-num text-2xl font-bold" style={{ color: 'var(--color-paper-50)' }}>
        {record.wins} - {record.losses}
      </p>
      <p className="text-xs opacity-50">
        {matches.length} partido{matches.length === 1 ? '' : 's'} jugado{matches.length === 1 ? '' : 's'} entre ustedes
      </p>

      {picaPicaMatchRecord && picaPicaDuels && picaPicaDuels.length > 0 && (
        <div className="pt-2 mt-1 space-y-1.5" style={{ borderTop: '1px solid rgba(203, 170, 106, 0.15)' }}>
          <p className="text-xs font-bold" style={{ color: 'var(--color-paper-100)' }}>
            Pica-Pica
          </p>
          <p className="text-xs opacity-70">
            {picaPicaMatchRecord.played} partido{picaPicaMatchRecord.played === 1 ? '' : 's'}: {picaPicaMatchRecord.won}G -{' '}
            {picaPicaMatchRecord.drawn}E - {picaPicaMatchRecord.lost}P
          </p>
          <p
            className="font-num text-xs opacity-60"
            style={{ color: picaPicaDiff > 0 ? 'var(--color-ember-500)' : picaPicaDiff < 0 ? LOST_COLOR : undefined }}
          >
            Diferencial: {signed(picaPicaDiff)}
          </p>
        </div>
      )}
    </div>
  )
}

export function PlayerProfileScreen({
  player,
  currentUser,
  onBack,
}: {
  player: User
  currentUser: User
  onBack: () => void
}) {
  useScrollToTop()
  const { matches } = useMatches(player.id, 0)
  const adn = useMemo(() => (matches ? computeAdn(matches, player.id) : null), [matches, player.id])
  const given = useAdnTitle(currentUser.id, player.id)
  const title = useMemo(() => (adn ? titleView(given ?? null, adn, player.name) : null), [adn, given, player.name])
  const streaks = useStreaks(player.id, 0)
  const rivalStats = useMemo(() => (matches ? computeRivalStats(matches, player.id) : null), [matches, player.id])
  const picaPicaMatchRecord = useMemo(
    () => (matches ? computePicaPicaMatchRecord(matches, player.id) : null),
    [matches, player.id],
  )
  const picaPicaPointDiff = useMemo(
    () => (matches ? computePicaPicaPointDiff(listPicaPicaDuels(matches, player.id)) : null),
    [matches, player.id],
  )
  const eloEvolution = useMemo(() => (matches ? buildEloEvolution(currentSeasonMatches(matches), player.id) : null), [matches, player.id])
  const played = matches?.length ?? 0
  const won =
    matches?.filter(
      (m) =>
        (m.winner === 'A' && m.team_a_player_ids.includes(player.id)) ||
        (m.winner === 'B' && m.team_b_player_ids.includes(player.id)),
    ).length ?? 0

  return (
    <div className="screen-fill flex flex-col">
      <ScreenHeader title="Perfil" onBack={onBack} />

      <div className="flex-1 flex flex-col justify-center gap-6 min-h-0">
        {/* Fila compacta: avatar + nombre + tier, todo junto — el peso
            visual va para las tarjetas de estadísticas de abajo. */}
        <div className="flex items-center gap-4 pt-1">
          <PlayerCoin name={player.name} />
          <div className="flex-1 min-w-0">
            <h3 className="font-poster text-[26px] leading-tight truncate" style={{ color: 'var(--color-paper-50)' }}>
              {player.name}
            </h3>
            {title && (
              <p className="text-sm font-bold truncate" style={{ color: title.color }}>
                {/* Mientras carga queda el lugar, así no aparece uno y después otro. */}
                {given === undefined ? '\u00a0' : title.title}
              </p>
            )}
          </div>
          {streaks &&
            (streaks.tier == null ? (
              <span className="text-xs opacity-60 shrink-0">En calibración</span>
            ) : (
              <TierTag tier={streaks.tier} previousTier={streaks.previousTier} />
            ))}
        </div>

        {matches && played > 0 && <AdnCard player={player} viewer={currentUser} matches={matches} adn={adn} title={title} />}

        {currentUser.id !== player.id && <HeadToHeadCard currentUser={currentUser} player={player} />}

        {matches === null ? (
          <p className="text-center opacity-60 py-6">Cargando...</p>
        ) : played === 0 ? (
          <p className="text-sm opacity-60 text-center py-6">Todavía no jugó ningún partido.</p>
        ) : (
          <PlayerStatBlocks
            played={played}
            won={won}
            streaks={streaks}
            picaPicaMatchRecord={picaPicaMatchRecord}
            picaPicaPointDiff={picaPicaPointDiff}
            rivalStats={rivalStats}
            eloEvolution={eloEvolution}
            pronoun="other"
          />
        )}
      </div>
    </div>
  )
}
