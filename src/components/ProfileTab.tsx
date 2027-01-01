import { useMemo, useState } from 'react'
import type { User } from '../types'
import { useMatches } from '../state/useMatches'
import { useStreaks } from '../state/useStreaks'
import { buildEloEvolution, currentSeasonMatches } from '../lib/eloEvolution'
import { computeAdn } from '../lib/adn'
import { titleView } from '../lib/adnTitles'
import { useAdnTitle } from '../state/useAdnTitle'
import { AdnCard } from './AdnCard'
import { PencilIcon } from './icons'
import { PlayerCoin } from './PlayerCoin'
import {
  computePicaPicaMatchRecord,
  computePicaPicaPointDiff,
  computeRivalStats,
  listPicaPicaDuels,
  PlayerStatBlocks,
  TierTag,
} from './PlayerStats'
import { ScreenHeader } from './ScreenHeader'

export function ProfileTab({
  user,
  onRenameSelf,
}: {
  user: User
  onRenameSelf: (name: string) => Promise<string | null>
}) {
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState(user.name)
  const [renameError, setRenameError] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)
  const { matches } = useMatches(user.id, 0)
  const adn = useMemo(() => (matches ? computeAdn(matches, user.id) : null), [matches, user.id])
  const given = useAdnTitle(user.id, user.id)
  const title = useMemo(() => (adn ? titleView(given ?? null, adn, user.name) : null), [adn, given, user.name])
  const streaks = useStreaks(user.id, 0)
  const rivalStats = useMemo(() => (matches ? computeRivalStats(matches, user.id) : null), [matches, user.id])
  const picaPicaMatchRecord = useMemo(() => (matches ? computePicaPicaMatchRecord(matches, user.id) : null), [matches, user.id])
  const picaPicaPointDiff = useMemo(
    () => (matches ? computePicaPicaPointDiff(listPicaPicaDuels(matches, user.id)) : null),
    [matches, user.id],
  )
  const eloEvolution = useMemo(() => (matches ? buildEloEvolution(currentSeasonMatches(matches), user.id) : null), [matches, user.id])
  const played = matches?.length ?? 0
  const won =
    matches?.filter(
      (m) =>
        (m.winner === 'A' && m.team_a_player_ids.includes(user.id)) ||
        (m.winner === 'B' && m.team_b_player_ids.includes(user.id)),
    ).length ?? 0
  const since = user.created_at ? new Date(user.created_at).getFullYear() : null

  const startEditName = () => {
    setNameDraft(user.name)
    setRenameError(null)
    setEditingName(true)
  }

  const saveEditName = async () => {
    if (renaming) return
    const name = nameDraft.trim()
    if (!name || name === user.name) {
      setEditingName(false)
      return
    }
    setRenaming(true)
    const err = await onRenameSelf(name)
    setRenaming(false)
    if (err) {
      setRenameError(err)
      return
    }
    setEditingName(false)
  }

  return (
    <div className="screen-fill flex flex-col">
      <ScreenHeader title="Mi perfil" />

      <div className="flex-1 flex flex-col justify-center gap-6 min-h-0">
      {/* Fila compacta: avatar + nombre (editable) + tier, todo junto en vez
          de apilado y centrado — el peso visual va para las tarjetas de
          estadísticas de abajo. */}
      <div className="flex items-center gap-4 pt-1">
        <PlayerCoin name={user.name} />
        <div className="flex-1 min-w-0">
          {editingName ? (
            <input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={saveEditName}
              autoFocus
              maxLength={40}
              disabled={renaming}
              className="font-poster text-xl bg-transparent border-b outline-none w-full disabled:opacity-50"
              style={{ color: 'var(--color-paper-50)', borderColor: 'var(--color-ember-600)' }}
            />
          ) : (
            <button type="button" onClick={startEditName} className="inline-flex items-center gap-2 max-w-full">
              <h3 className="font-poster text-[26px] leading-tight truncate" style={{ color: 'var(--color-paper-50)' }}>
                {user.name}
              </h3>
              <PencilIcon className="w-4 h-4 opacity-40 shrink-0" style={{ color: 'var(--color-paper-100)' }} />
            </button>
          )}
          {renameError && (
            <p className="text-xs mt-1" style={{ color: '#ef8a7e' }}>
              {renameError}
            </p>
          )}
          {title && (
            <p className="text-sm font-bold truncate" style={{ color: title.color }}>
              {/* Mientras carga queda el lugar, así no aparece uno y después otro. */}
              {given === undefined ? '\u00a0' : title.title}
            </p>
          )}
          {since && <p className="text-xs opacity-60 truncate">Jugando desde {since}</p>}
        </div>
        {streaks &&
          (streaks.tier == null ? (
            <span className="text-xs opacity-60 shrink-0">En calibración</span>
          ) : (
            <TierTag tier={streaks.tier} previousTier={streaks.previousTier} />
          ))}
      </div>

      {matches && <AdnCard player={user} viewer={user} matches={matches} adn={adn} title={title} />}

      <PlayerStatBlocks
        played={played}
        won={won}
        streaks={streaks}
        picaPicaMatchRecord={picaPicaMatchRecord}
        picaPicaPointDiff={picaPicaPointDiff}
        rivalStats={rivalStats}
        eloEvolution={eloEvolution}
        pronoun="self"
      />
      </div>
    </div>
  )
}
