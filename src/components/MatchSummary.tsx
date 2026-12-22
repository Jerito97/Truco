import type { ActiveMatch, MatchEloRow } from '../types'
import { EloDeltaCard } from './EloDeltaCard'
import { RefreshIcon } from './icons'
import { MatchResultCard } from './MatchResultCard'
import { ShareResultButton } from './ShareResultButton'
import type { ShareableMatch } from '../lib/shareImage'
import { aggregatePicaPicaRounds } from '../lib/picaPica'
import { averageEloBefore, buildEloPlayerDeltas } from '../lib/eloDisplay'
import { winnerHeadline } from '../lib/winnerHeadline'

export function MatchSummary({
  match,
  isSyncPending,
  elo,
  onRematch,
  onNewMatch,
  onBackToTournament,
}: {
  match: ActiveMatch
  isSyncPending: boolean
  // null mientras el partido todavía no terminó de sincronizar con el
  // servidor (o si no se pudo calcular): en ese caso no mostramos la
  // tarjeta de Elo en vez de inventar números.
  elo: MatchEloRow[] | null
  onRematch: () => void
  onNewMatch: () => void
  onBackToTournament?: (tournamentId: string) => void
}) {
  const eloDeltas = elo
    ? buildEloPlayerDeltas(
        match.teamAPlayerIds,
        match.teamAPlayerNames,
        match.teamBPlayerIds,
        match.teamBPlayerNames,
        elo,
        match.picaPicaRoundsHistory,
      )
    : []
  const tournamentId = match.tournamentContext?.tournamentId
  const aWins = match.scoreA >= match.scoreB
  const headline = aWins
    ? winnerHeadline(match.teamAName, match.teamAPlayerNames)
    : winnerHeadline(match.teamBName, match.teamBPlayerNames)
  const durationSeconds = match.finishedAt
    ? Math.round((new Date(match.finishedAt).getTime() - new Date(match.startedAt).getTime()) / 1000)
    : null

  const shareableMatch: ShareableMatch = {
    teamAName: match.teamAName,
    teamBName: match.teamBName,
    teamAPlayerNames: match.teamAPlayerNames,
    teamBPlayerNames: match.teamBPlayerNames,
    scoreA: match.scoreA,
    scoreB: match.scoreB,
    playedAt: match.finishedAt ?? new Date().toISOString(),
    scoreEvents: match.scoreEvents,
    durationSeconds,
    picaPicaDuels: aggregatePicaPicaRounds(match.picaPicaRoundsHistory),
  }

  const shareText = `${headline} ${match.scoreA} - ${match.scoreB}`

  const actions = tournamentId ? (
    <div className="grid gap-2.5">
      <button
        type="button"
        onClick={() => onBackToTournament?.(tournamentId)}
        className="w-full py-2.5 rounded-xl font-bold border-2"
        style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'var(--color-rojo-600)', color: 'var(--color-paper-50)' }}
      >
        Volver al torneo
      </button>
      <ShareResultButton match={shareableMatch} shareText={shareText} tone="ember" />
    </div>
  ) : (
    <div className="grid gap-2.5">
      <button
        type="button"
        onClick={onRematch}
        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-poster text-xl tracking-wide border-2"
        style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'var(--color-rojo-600)', color: 'var(--color-paper-50)' }}
      >
        <RefreshIcon className="w-5 h-5" />
        Revancha
      </button>
      <div className="grid grid-cols-2 gap-2.5 text-sm">
        <ShareResultButton match={shareableMatch} shareText={shareText} tone="ember" label="Compartir" />
        <button
          type="button"
          onClick={onNewMatch}
          className="w-full py-2.5 rounded-xl font-bold border"
          style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
        >
          Armar otro partido
        </button>
      </div>
    </div>
  )

  return (
    <div className="screen-fill-no-header flex flex-col justify-center gap-5">
      <MatchResultCard
        eyebrow="Partido finalizado"
        teamAName={match.teamAName}
        teamBName={match.teamBName}
        teamAPlayerNames={match.teamAPlayerNames}
        teamBPlayerNames={match.teamBPlayerNames}
        scoreA={match.scoreA}
        scoreB={match.scoreB}
        aWins={aWins}
        picaPicaPlayed={match.picaPicaRounds > 0}
        picaPicaTotalA={match.picaPicaTotalA}
        picaPicaTotalB={match.picaPicaTotalB}
        picaPicaRounds={match.picaPicaRoundsHistory}
        durationSeconds={durationSeconds}
        scoreEvents={match.scoreEvents}
        actions={actions}
      />

      <p className="text-center text-xs opacity-60 -mt-2">
        {isSyncPending ? 'Se va a guardar en cuanto haya señal' : 'Guardado ✓'}
      </p>

      <EloDeltaCard
        deltas={eloDeltas}
        teamAName={match.teamAName}
        teamBName={match.teamBName}
        avgBeforeA={averageEloBefore(eloDeltas, 'A')}
        avgBeforeB={averageEloBefore(eloDeltas, 'B')}
      />
    </div>
  )
}
