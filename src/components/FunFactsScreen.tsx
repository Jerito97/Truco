import type { Tier } from '../../api/_lib/tier'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import type { FinishedMatch, User } from '../types'
import type { SeasonFunFacts, SeasonUpset } from '../../api/_lib/season'
import { formatDate } from '../lib/formatDate'
import { formatDuration } from '../lib/formatDuration'
import { joinNames } from '../lib/joinNames'
import {
  BoltIcon,
  CalendarIcon,
  CardsIcon,
  ChartIcon,
  ClockIcon,
  DuelIcon,
  MoonIcon,
  NetworkIcon,
  PeopleIcon,
  VersusIcon,
} from './icons'
import { MatchDetailScreen } from './MatchDetailScreen'
import { ScreenHeader } from './ScreenHeader'

interface FunFactsResponse {
  funFacts: SeasonFunFacts
}


const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

function SectionLabel({ children }: { children: string }) {
  return <p className="text-xs font-bold uppercase tracking-wide opacity-50 pl-1 mb-2.5">{children}</p>
}

function FactCard({
  icon,
  stat,
  detail,
  onClick,
}: {
  icon: ReactNode
  stat: string
  detail: string
  onClick?: () => void
}) {
  const Wrapper = onClick ? 'button' : 'div'
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className="panel w-full text-left rounded-2xl p-4 flex gap-3 items-start"
    >
      <div
        className="panel w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-num font-bold text-base mb-1" style={{ color: 'var(--color-ember-500)' }}>
          {stat}
        </p>
        <p className="text-xs opacity-75 leading-relaxed">{detail}</p>
      </div>
    </Wrapper>
  )
}

const ICON_CLASS = 'w-5 h-5'
const ICON_STYLE = { color: 'var(--color-ember-500)' }

// "Nara (Tier 3), Chope (Tier 4) y Will (en calibración) les ganaron a...": el
// tier que tenía cada uno ese día. Si fue de los primeros partidos del año y
// todavía no lo tenía nadie, se aclara una sola vez.
function upsetDetail(u: SeasonUpset): string {
  const nobodyHadTier = [...u.winnerTiers, ...u.loserTiers].every((t) => t === null)
  const team = (names: string[], tiers: (Tier | null)[]) =>
    joinNames(nobodyHadTier ? names : names.map((n, i) => `${n} (${tiers[i] ? `Tier\u00a0${tiers[i]}` : 'en calibración'})`))
  const verb = `${u.loserNames.length > 1 ? 'les' : 'le'} ${u.winnerNames.length > 1 ? 'ganaron' : 'ganó'}`
  const note = nobodyHadTier ? ', cuando todavía nadie tenía tier' : ''
  return `El batacazo del año: ${team(u.winnerNames, u.winnerTiers)} ${verb} a ${team(u.loserNames, u.loserTiers)}, ${u.scoreWinner}-${u.scoreLoser} el ${formatDate(u.playedAt)}${note}: el mayor salto de Elo de la temporada en un solo partido.`
}

function totalTime(f: Pick<SeasonFunFacts, 'totalDurationSeconds' | 'totalDurationEstimated'>): string {
  if (!f.totalDurationEstimated) return formatDuration(f.totalDurationSeconds)
  const hours = Math.round(f.totalDurationSeconds / 3600)
  return hours <= 1 ? 'una hora' : `unas ${hours} horas`
}

export function FunFactsScreen({
  year,
  currentUser,
  onBack,
}: {
  year: number
  currentUser: User
  onBack: () => void
}) {
  const [data, setData] = useState<FunFactsResponse | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    setData(null)
    setError(false)
    fetch(`/api/leaderboard?season=${year}&userId=${currentUser.id}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<FunFactsResponse>
      })
      .then(setData)
      .catch(() => setError(true))
  }, [year, currentUser.id])

  // Partido más largo/corto y los márgenes de pica-pica solo traen el
  // matchId (este resumen no manda el partido entero): se busca acá, igual
  // que en SeasonRecapScreen.
  const [matchIdToLoad, setMatchIdToLoad] = useState<string | null>(null)
  const [loadedMatch, setLoadedMatch] = useState<FinishedMatch | null>(null)
  const [matchLoadError, setMatchLoadError] = useState(false)

  useEffect(() => {
    if (!matchIdToLoad) return
    setLoadedMatch(null)
    setMatchLoadError(false)
    fetch(`/api/matches?id=${matchIdToLoad}&userId=${currentUser.id}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<FinishedMatch>
      })
      .then(setLoadedMatch)
      .catch(() => setMatchLoadError(true))
  }, [matchIdToLoad, currentUser.id])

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
          <p className="text-sm text-center py-4" style={{ color: '#ef8a7e' }}>
            No se pudo cargar el partido.
          </p>
        ) : (
          <p className="text-center opacity-60 py-6">Cargando...</p>
        )}
      </div>
    )
  }

  const f = data?.funFacts

  return (
    <div className="screen-fill flex flex-col gap-4">
      <ScreenHeader title="Datos curiosos" subtitle={`Temporada ${year} · el año del grupo`} onBack={onBack} />

      {error && (
        <p className="text-sm text-center py-4" style={{ color: '#ef8a7e' }}>
          No se pudieron cargar los datos curiosos.
        </p>
      )}
      {!error && data === null && <p className="text-center opacity-60 py-6">Cargando...</p>}
      {!error && f && f.totalMatches === 0 && (
        <p className="text-sm opacity-60 text-center py-4">Todavía no se jugó ningún partido esta temporada.</p>
      )}

      {!error && f && f.totalMatches > 0 && (
        <div className="flex flex-col gap-5 pb-4">
          <div>
            <SectionLabel>Volumen / actividad</SectionLabel>
            <div className="flex flex-col gap-2.5">
              <FactCard
                icon={<ChartIcon className={ICON_CLASS} style={ICON_STYLE} />}
                stat={`${f.totalPoints} puntos`}
                detail="Sumaron entre todos, en toda la temporada."
              />
              {f.totalDurationSeconds > 0 && (
                <FactCard
                  icon={<ClockIcon className={ICON_CLASS} style={ICON_STYLE} />}
                  stat={totalTime(f)}
                  detail="Jugó el grupo entero de Truco esta temporada, sumando cada partido."
                />
              )}
              <FactCard
                icon={<CardsIcon className={ICON_CLASS} style={ICON_STYLE} />}
                stat={`${f.totalMatches} partidos`}
                detail="Se jugaron en total esta temporada."
              />
              {f.busiestMonth && (
                <FactCard
                  icon={<CalendarIcon className={ICON_CLASS} style={ICON_STYLE} />}
                  stat={MONTH_NAMES[f.busiestMonth.month]}
                  detail={`Fue el mes con más partidos: se jugaron ${f.busiestMonth.count}, más que en cualquier otro mes.`}
                />
              )}
              {f.busiestDay && (
                <FactCard
                  icon={<MoonIcon className={ICON_CLASS} style={ICON_STYLE} />}
                  stat={formatDate(`${f.busiestDay.date}T00:00:00`)}
                  detail={`Fue la noche con más partidos jugados de una sola tanda: ${f.busiestDay.count}.`}
                />
              )}
            </div>
          </div>

          <div>
            <SectionLabel>Cruces entre jugadores</SectionLabel>
            <div className="flex flex-col gap-2.5">
              {f.clasico && (
                <FactCard
                  icon={<VersusIcon className={ICON_CLASS} style={ICON_STYLE} />}
                  stat={`${f.clasico.playerAName} vs. ${f.clasico.playerBName}`}
                  detail={`Se cruzaron ${f.clasico.timesFaced} veces esta temporada: el enfrentamiento más repetido del año.`}
                />
              )}
              {f.mostPlayedTeam && (
                <FactCard
                  icon={<PeopleIcon className={ICON_CLASS} style={ICON_STYLE} />}
                  stat={joinNames(f.mostPlayedTeam.playerNames)}
                  detail={`Jugaron juntos ${f.mostPlayedTeam.played} partidos esta temporada, más que cualquier otro grupo.`}
                />
              )}
              {f.mostSocial && (
                <FactCard
                  icon={<NetworkIcon className={ICON_CLASS} style={ICON_STYLE} />}
                  stat={f.mostSocial.name}
                  detail={`Enfrentó a ${f.mostSocial.rivalsCount} rivales distintos: nadie jugó contra tanta gente diferente.`}
                />
              )}
              {f.bestTeam && (
                <FactCard
                  icon={<PeopleIcon className={ICON_CLASS} style={ICON_STYLE} />}
                  stat={joinNames(f.bestTeam.playerNames)}
                  detail={`El mejor equipo de la temporada: jugaron juntos ${f.bestTeam.played} partidos y ganaron ${f.bestTeam.won} (${Math.round(f.bestTeam.winRate * 100)}% de efectividad).`}
                />
              )}
            </div>
          </div>

          {(f.biggestUpset || f.longestMatch || f.shortestMatch) && (
            <div>
              <SectionLabel>Partidos</SectionLabel>
              <div className="flex flex-col gap-2.5">
                {f.biggestUpset && (
                  <FactCard
                    icon={<BoltIcon className={ICON_CLASS} style={ICON_STYLE} />}
                    stat={`+${f.biggestUpset.eloSwing} Elo`}
                    detail={upsetDetail(f.biggestUpset)}
                    onClick={() => setMatchIdToLoad(f.biggestUpset!.matchId)}
                  />
                )}
                {f.longestMatch && (
                  <FactCard
                    icon={<ClockIcon className={ICON_CLASS} style={ICON_STYLE} />}
                    stat={`${formatDuration(f.longestMatch.durationSeconds)} de partido`}
                    detail={`El más largo de la temporada: ${joinNames(f.longestMatch.teamANames)} vs. ${joinNames(f.longestMatch.teamBNames)}, el ${formatDate(f.longestMatch.playedAt)}.`}
                    onClick={() => setMatchIdToLoad(f.longestMatch!.matchId)}
                  />
                )}
                {f.shortestMatch && (
                  <FactCard
                    icon={<ClockIcon className={ICON_CLASS} style={ICON_STYLE} />}
                    stat={`${formatDuration(f.shortestMatch.durationSeconds)} de partido`}
                    detail={`El más corto de la temporada: ${joinNames(f.shortestMatch.teamANames)} vs. ${joinNames(f.shortestMatch.teamBNames)}, el ${formatDate(f.shortestMatch.playedAt)}.`}
                    onClick={() => setMatchIdToLoad(f.shortestMatch!.matchId)}
                  />
                )}
              </div>
            </div>
          )}

          {f.totalPicaPicaDuels > 0 && (
            <div>
              <SectionLabel>Pica-pica</SectionLabel>
              <div className="flex flex-col gap-2.5">
                <FactCard
                  icon={<DuelIcon className={ICON_CLASS} style={ICON_STYLE} />}
                  stat={`${f.totalPicaPicaDuels} duelos`}
                  detail="Se jugaron esta temporada (aproximado: a veces se entra a pica-pica y no se llega a cargar nada)."
                />
                {f.biggestPicaPicaMargin && (
                  <FactCard
                    icon={<DuelIcon className={ICON_CLASS} style={ICON_STYLE} />}
                    stat={`Paliza de ${f.biggestPicaPicaMargin.margin}`}
                    detail={`${f.biggestPicaPicaMargin.winnerName} le sacó esa diferencia a ${f.biggestPicaPicaMargin.loserName}, el ${formatDate(f.biggestPicaPicaMargin.playedAt)}.`}
                    onClick={() => setMatchIdToLoad(f.biggestPicaPicaMargin!.matchId)}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
