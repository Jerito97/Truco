import { useEffect, useState } from 'react'
import type { FinishedMatch, User } from '../types'
import type { SeasonSummary } from '../../api/_lib/season'
import { formatDate } from '../lib/formatDate'
import { formatDuration } from '../lib/formatDuration'
import { joinNames } from '../lib/joinNames'
import { ClockIcon, CrownIcon, PeopleIcon } from './icons'
import { EloEvolutionChart } from './EloEvolutionChart'
import { MatchDetailScreen } from './MatchDetailScreen'
import { TierTag } from './PlayerStats'
import { ScreenHeader } from './ScreenHeader'

interface SeasonResponse extends SeasonSummary {
  year: number
  closed: boolean
}

const CARD_STYLE = { borderColor: 'rgba(203, 170, 106, 0.25)', backgroundColor: 'rgba(203, 170, 106, 0.04)' }

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

function Avatar({ name, highlight }: { name: string; highlight?: boolean }) {
  return (
    <div
      className="w-9 h-9 rounded-full border flex items-center justify-center font-bold text-xs shrink-0"
      style={{ borderColor: highlight ? 'var(--color-ember-500)' : 'var(--color-ember-600)', color: 'var(--color-ember-500)' }}
    >
      {initials(name)}
    </div>
  )
}

function SectionLabel({ children }: { children: string }) {
  return <p className="text-xs font-bold uppercase tracking-wide opacity-50 pl-1 mb-2.5">{children}</p>
}

// Quiebre de "capítulo" (línea-rombo-título-rombo-línea, mismo adorno que
// ScreenHeader pero con texto en el medio): separa visualmente "de todos"
// de "lo tuyo" dentro del resumen, que si no quedan todas las tarjetas
// mezcladas con el mismo peso visual.
function ChapterDivider({ children }: { children: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 mt-2">
      <span
        className="h-px w-8"
        style={{ backgroundImage: 'linear-gradient(to left, rgba(203, 170, 106, 0.6), transparent)' }}
      />
      <span className="w-1.5 h-1.5 rotate-45 shrink-0" style={{ backgroundColor: 'var(--color-ember-500)' }} />
      <h3 className="font-poster text-lg tracking-wide px-0.5" style={{ color: 'var(--color-ember-500)' }}>
        {children}
      </h3>
      <span className="w-1.5 h-1.5 rotate-45 shrink-0" style={{ backgroundColor: 'var(--color-ember-500)' }} />
      <span
        className="h-px w-8"
        style={{ backgroundImage: 'linear-gradient(to right, rgba(203, 170, 106, 0.6), transparent)' }}
      />
    </div>
  )
}

function BoltIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" fill="var(--color-ember-500)" />
    </svg>
  )
}

// Distinto del rayo del batacazo a propósito: el batacazo es sorpresa (un
// desfavorecido que ganó), esto es paliza (la mayor diferencia de puntos,
// sin importar quién era favorito) — dos cosas distintas, no la misma idea
// con otro nombre.
function ClashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 20L20 4M4 4l16 16" stroke="var(--color-ember-500)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

export function SeasonRecapScreen({ year, currentUser, onBack }: { year: number; currentUser: User; onBack: () => void }) {
  const [data, setData] = useState<SeasonResponse | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    setData(null)
    setError(false)
    fetch(`/api/leaderboard?season=${year}&userId=${currentUser.id}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<SeasonResponse>
      })
      .then(setData)
      .catch(() => setError(true))
  }, [year, currentUser.id])

  const myIndex = data?.standings.findIndex((s) => s.userId === currentUser.id) ?? -1
  const myStanding = myIndex >= 5 ? data?.standings[myIndex] : undefined

  // Al tocar "el batacazo del año" o "la paliza del año" solo tenemos el
  // matchId (el resumen de temporada no manda el partido entero): se busca
  // acá, igual que MatchDetailScreen lo pide en cualquier otro lado de la app.
  const [matchIdToLoad, setMatchIdToLoad] = useState<string | null>(null)
  const [loadedMatch, setLoadedMatch] = useState<FinishedMatch | null>(null)
  const [matchLoadError, setMatchLoadError] = useState(false)

  useEffect(() => {
    if (!matchIdToLoad) return
    setLoadedMatch(null)
    setMatchLoadError(false)
    fetch(`/api/matches?id=${matchIdToLoad}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<FinishedMatch>
      })
      .then(setLoadedMatch)
      .catch(() => setMatchLoadError(true))
  }, [matchIdToLoad])

  function closeMatch() {
    setMatchIdToLoad(null)
    setLoadedMatch(null)
    setMatchLoadError(false)
  }

  if (loadedMatch) {
    return <MatchDetailScreen match={loadedMatch} onBack={closeMatch} />
  }

  if (matchIdToLoad) {
    return (
      <div className="screen-fill flex flex-col">
        <ScreenHeader title="Partido" onBack={closeMatch} />
        {matchLoadError ? (
          <p className="text-sm text-center py-4" style={{ color: '#d9695f' }}>
            No se pudo cargar el partido.
          </p>
        ) : (
          <p className="text-center opacity-60 py-6">Cargando...</p>
        )}
      </div>
    )
  }

  return (
    <div className="screen-fill flex flex-col gap-4">
      <ScreenHeader
        title={`Temporada ${year}`}
        subtitle={data ? `1 ene — 31 dic · ${data.closed ? 'Temporada cerrada' : 'En curso'}` : undefined}
        onBack={onBack}
      />

      {error && (
        <p className="text-sm text-center py-4" style={{ color: '#d9695f' }}>
          No se pudo cargar la temporada.
        </p>
      )}
      {!error && data === null && <p className="text-center opacity-60 py-6">Cargando...</p>}
      {!error && data && data.standings.length === 0 && (
        <p className="text-sm opacity-60 text-center py-4">Todavía no se jugó ningún partido esta temporada.</p>
      )}

      {!error && data && data.champion && (
        <div className="flex flex-col gap-5 pb-4">
          <div
            className="rounded-2xl border px-5 py-7 text-center"
            style={{
              borderColor: 'var(--color-ember-600)',
              background: 'linear-gradient(180deg, rgba(203, 170, 106, 0.12), rgba(203, 170, 106, 0.03))',
            }}
          >
            <CrownIcon className="w-7 h-7 mx-auto mb-2" style={{ color: 'var(--color-ember-500)' }} />
            <p
              className="text-xs font-bold uppercase mb-1.5"
              style={{ color: 'var(--color-ember-500)', letterSpacing: '0.14em' }}
            >
              Campeón de la temporada
            </p>
            <h2 className="font-poster text-3xl mb-3" style={{ color: 'var(--color-paper-50)' }}>
              {data.champion.name}
            </h2>
            <div className="flex items-center justify-center gap-2.5">
              <span className="font-num font-bold text-xl" style={{ color: 'var(--color-ember-500)' }}>
                {data.champion.elo}
              </span>
              {data.champion.calibrating ? (
                <span className="text-xs opacity-60 shrink-0">En calibración</span>
              ) : (
                <TierTag tier={data.champion.tier} />
              )}
            </div>
          </div>

          <ChapterDivider>Entre todos</ChapterDivider>

          <div>
            <SectionLabel>Posición final</SectionLabel>
            <div className="rounded-2xl border px-4" style={CARD_STYLE}>
              <div className="divide-y" style={{ borderColor: 'rgba(203, 170, 106, 0.12)' }}>
                {data.standings.slice(0, 5).map((s, i) => (
                  <div key={s.userId} className="flex items-center gap-3 py-2.5">
                    <span
                      className="font-num text-sm font-bold w-4 text-center shrink-0"
                      style={{ color: i === 0 ? 'var(--color-ember-500)' : 'var(--color-paper-100)', opacity: i === 0 ? 1 : 0.6 }}
                    >
                      {i + 1}
                    </span>
                    <Avatar name={s.name} />
                    <span
                      className="flex-1 font-bold truncate"
                      style={{ color: s.userId === currentUser.id ? 'var(--color-ember-500)' : 'var(--color-paper-50)' }}
                    >
                      {s.name}
                      {s.userId === currentUser.id && ' (vos)'}
                    </span>
                    {s.calibrating ? (
                      <span className="text-xs opacity-60 shrink-0">En calibración</span>
                    ) : (
                      <TierTag tier={s.tier} />
                    )}
                    <span className="font-num font-bold text-sm w-12 text-right shrink-0" style={{ color: 'var(--color-paper-50)' }}>
                      {s.elo}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {myStanding && (
              <div
                className="rounded-2xl border px-4 py-2.5 mt-2 flex items-center gap-3"
                style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'rgba(203, 170, 106, 0.08)' }}
              >
                <span className="font-num text-sm font-bold w-4 text-center shrink-0" style={{ color: 'var(--color-ember-500)' }}>
                  {myIndex + 1}
                </span>
                <Avatar name={myStanding.name} highlight />
                <span className="flex-1 font-bold truncate" style={{ color: 'var(--color-ember-500)' }}>
                  Vos
                </span>
                {myStanding.calibrating ? (
                  <span className="text-xs opacity-60 shrink-0">En calibración</span>
                ) : (
                  <TierTag tier={myStanding.tier} />
                )}
                <span className="font-num font-bold text-sm w-12 text-right shrink-0" style={{ color: 'var(--color-ember-500)' }}>
                  {myStanding.elo}
                </span>
              </div>
            )}
          </div>

          {(data.peakElo || data.bestStreak || data.mostActive || data.mostImproved) && (
            <div>
              <SectionLabel>Destacados de la temporada</SectionLabel>
              <div className="grid grid-cols-2 gap-2.5">
                {data.peakElo && (
                  <div className="rounded-2xl border text-center px-2 py-4" style={CARD_STYLE}>
                    <p className="text-[10px] uppercase tracking-wide opacity-55 mb-2">Pico de Elo</p>
                    <p className="font-bold mb-0.5 truncate" style={{ color: 'var(--color-paper-50)' }}>
                      {data.peakElo.name}
                    </p>
                    <p className="font-num font-bold text-xl" style={{ color: 'var(--color-ember-500)' }}>
                      {data.peakElo.value}
                    </p>
                  </div>
                )}
                {data.bestStreak && (
                  <div className="rounded-2xl border text-center px-2 py-4" style={CARD_STYLE}>
                    <p className="text-[10px] uppercase tracking-wide opacity-55 mb-2">Mejor racha</p>
                    <p className="font-bold mb-0.5 truncate" style={{ color: 'var(--color-paper-50)' }}>
                      {data.bestStreak.name}
                    </p>
                    <p className="font-num font-bold text-xl" style={{ color: 'var(--color-ember-500)' }}>
                      {data.bestStreak.value} seguidas
                    </p>
                  </div>
                )}
                {data.mostActive && (
                  <div className="rounded-2xl border text-center px-2 py-4" style={CARD_STYLE}>
                    <p className="text-[10px] uppercase tracking-wide opacity-55 mb-2">El más activo</p>
                    <p className="font-bold mb-0.5 truncate" style={{ color: 'var(--color-paper-50)' }}>
                      {data.mostActive.name}
                    </p>
                    <p className="font-num font-bold text-xl" style={{ color: 'var(--color-ember-500)' }}>
                      {data.mostActive.played} partidos
                    </p>
                  </div>
                )}
                {data.mostImproved && (
                  <div className="rounded-2xl border text-center px-2 py-4" style={CARD_STYLE}>
                    <p className="text-[10px] uppercase tracking-wide opacity-55 mb-2">El que más mejoró</p>
                    <p className="font-bold mb-0.5 truncate" style={{ color: 'var(--color-paper-50)' }}>
                      {data.mostImproved.name}
                    </p>
                    <p className="font-num font-bold text-xl" style={{ color: 'var(--color-ember-500)' }}>
                      +{data.mostImproved.eloGain} Elo
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {data.bestDuo && (
            <div>
              <SectionLabel>Mejor dupla</SectionLabel>
              <div className="rounded-2xl border p-4" style={CARD_STYLE}>
                <div className="flex items-center gap-2 mb-2">
                  <PeopleIcon className="w-4 h-4" style={{ color: 'var(--color-ember-500)' }} />
                  <span className="font-bold text-sm" style={{ color: 'var(--color-paper-50)' }}>
                    {data.bestDuo.playerAName} y {data.bestDuo.playerBName}
                  </span>
                </div>
                <p className="text-xs opacity-60 mb-2.5">
                  Jugaron {data.bestDuo.played} partidos juntos y ganaron {data.bestDuo.won}.
                </p>
                <div
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5"
                  style={{ backgroundColor: 'rgba(203, 170, 106, 0.1)' }}
                >
                  <span className="font-num font-bold text-sm" style={{ color: 'var(--color-ember-500)' }}>
                    {Math.round(data.bestDuo.winRate * 100)}% de efectividad
                  </span>
                </div>
              </div>
            </div>
          )}

          {data.marathon && (
            <div>
              <SectionLabel>Partido maratón</SectionLabel>
              <button
                type="button"
                onClick={() => setMatchIdToLoad(data.marathon!.matchId)}
                className="w-full text-left rounded-2xl border p-4"
                style={CARD_STYLE}
              >
                <div className="flex items-center gap-2 mb-2">
                  <ClockIcon className="w-4 h-4" style={{ color: 'var(--color-ember-500)' }} />
                  <span className="font-bold text-sm" style={{ color: 'var(--color-paper-50)' }}>
                    {joinNames(data.marathon.teamANames)} vs {joinNames(data.marathon.teamBNames)}
                  </span>
                </div>
                <p className="text-xs opacity-60 mb-2.5">{formatDate(data.marathon.playedAt)}</p>
                <div
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5"
                  style={{ backgroundColor: 'rgba(203, 170, 106, 0.1)' }}
                >
                  <span className="font-num font-bold text-sm" style={{ color: 'var(--color-ember-500)' }}>
                    {formatDuration(data.marathon.durationSeconds)} de partido
                  </span>
                </div>
              </button>
            </div>
          )}

          {data.biggestUpset && (
            <div>
              <SectionLabel>El batacazo del año</SectionLabel>
              <button
                type="button"
                onClick={() => setMatchIdToLoad(data.biggestUpset!.matchId)}
                className="w-full text-left rounded-2xl border p-4"
                style={CARD_STYLE}
              >
                <div className="flex items-center gap-2 mb-2">
                  <BoltIcon />
                  <span className="font-bold text-sm" style={{ color: 'var(--color-paper-50)' }}>
                    {joinNames(data.biggestUpset.winnerNames)} (Tier {data.biggestUpset.winnerTier}){' '}
                    {data.biggestUpset.winnerNames.length > 1 ? 'le ganaron' : 'le ganó'} a{' '}
                    {joinNames(data.biggestUpset.loserNames)} (Tier {data.biggestUpset.loserTier})
                  </span>
                </div>
                <p className="text-xs opacity-60 mb-2.5 leading-relaxed">
                  {formatDate(data.biggestUpset.playedAt)} · {data.biggestUpset.scoreWinner} - {data.biggestUpset.scoreLoser}. El
                  resultado le{data.biggestUpset.winnerNames.length > 1 ? 's' : ''} valió a{' '}
                  {joinNames(data.biggestUpset.winnerNames)} el mayor salto de Elo de la temporada.
                </p>
                <div className="flex items-center gap-1.5">
                  <span className="font-num font-bold text-base" style={{ color: 'var(--color-ember-500)' }}>
                    +{data.biggestUpset.eloSwing}
                  </span>
                  <span className="text-[11px] opacity-50">de Elo en un solo partido</span>
                </div>
              </button>
            </div>
          )}

          {data.biggestPicaPicaBlowout && (
            <div>
              <SectionLabel>La paliza del año (pica-pica)</SectionLabel>
              <button
                type="button"
                onClick={() => setMatchIdToLoad(data.biggestPicaPicaBlowout!.matchId)}
                className="w-full text-left rounded-2xl border p-4"
                style={CARD_STYLE}
              >
                <div className="flex items-center gap-2 mb-2">
                  <ClashIcon />
                  <span className="font-bold text-sm" style={{ color: 'var(--color-paper-50)' }}>
                    {data.biggestPicaPicaBlowout.winnerName} le sacó {data.biggestPicaPicaBlowout.margin} de diferencia a{' '}
                    {data.biggestPicaPicaBlowout.loserName}
                  </span>
                </div>
                <p className="text-xs opacity-60 mb-2.5">
                  {formatDate(data.biggestPicaPicaBlowout.playedAt)} · {data.biggestPicaPicaBlowout.scoreWinner} -{' '}
                  {data.biggestPicaPicaBlowout.scoreLoser}
                </p>
                <div
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5"
                  style={{ backgroundColor: 'rgba(203, 170, 106, 0.1)' }}
                >
                  <span className="font-num font-bold text-sm" style={{ color: 'var(--color-ember-500)' }}>
                    Paliza de {data.biggestPicaPicaBlowout.margin}
                  </span>
                </div>
              </button>
            </div>
          )}

          {(data.myStats || data.myEvolution.length >= 2) && (
            <div
              className="rounded-3xl border p-4 flex flex-col gap-4"
              style={{
                borderColor: 'var(--color-ember-600)',
                background: 'linear-gradient(180deg, rgba(203, 170, 106, 0.1), rgba(203, 170, 106, 0.02))',
              }}
            >
              <ChapterDivider>Tu temporada</ChapterDivider>
              {data.myStats && (
              <div className="rounded-2xl border p-4" style={CARD_STYLE}>
                <div className="grid grid-cols-3 gap-2 text-center mb-3">
                  <div>
                    <p className="font-num font-bold text-xl" style={{ color: 'var(--color-paper-50)' }}>
                      {data.myStats.played}
                    </p>
                    <p className="text-[10px] opacity-55 mt-0.5">Partidos</p>
                  </div>
                  <div>
                    <p className="font-num font-bold text-xl" style={{ color: 'var(--color-ember-500)' }}>
                      {data.myStats.won}
                    </p>
                    <p className="text-[10px] opacity-55 mt-0.5">Ganados</p>
                  </div>
                  <div>
                    <p className="font-num font-bold text-xl" style={{ color: 'var(--color-paper-50)', opacity: 0.6 }}>
                      {data.myStats.lost}
                    </p>
                    <p className="text-[10px] opacity-55 mt-0.5">Perdidos</p>
                  </div>
                </div>
                <div className="divide-y" style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-xs opacity-60">Efectividad</span>
                    <span className="font-num font-bold text-sm" style={{ color: 'var(--color-ember-500)' }}>
                      {Math.round(data.myStats.winRate * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-xs opacity-60">Compañeros distintos</span>
                    <span className="font-num font-bold text-sm" style={{ color: 'var(--color-paper-50)' }}>
                      {data.myStats.teammatesCount}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-xs opacity-60">Rivales distintos</span>
                    <span className="font-num font-bold text-sm" style={{ color: 'var(--color-paper-50)' }}>
                      {data.myStats.rivalsCount}
                    </span>
                  </div>
                  {data.myNemesis && (
                    <div className="flex items-center justify-between py-2 gap-2">
                      <span className="text-xs opacity-60 shrink-0">Tu verdugo</span>
                      <span className="text-xs text-right" style={{ color: '#d9695f' }}>
                        {data.myNemesis.rivalName} ({data.myNemesis.lost} de {data.myNemesis.played})
                      </span>
                    </div>
                  )}
                  {data.myFavoriteVictim && (
                    <div className="flex items-center justify-between py-2 gap-2">
                      <span className="text-xs opacity-60 shrink-0">Tu víctima favorita</span>
                      <span className="text-xs text-right" style={{ color: 'var(--color-ember-500)' }}>
                        {data.myFavoriteVictim.rivalName} ({data.myFavoriteVictim.won} de {data.myFavoriteVictim.played})
                      </span>
                    </div>
                  )}
                </div>
              </div>
              )}

              {data.myEvolution.length >= 2 && <EloEvolutionChart points={data.myEvolution} />}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
