import type { ReactNode } from 'react'
import type { PicaPicaRoundResult, ScoreEvent } from '../types'
import { ClockIcon } from './icons'
import { aggregatePicaPicaRounds } from '../lib/picaPica'
import { formatDuration } from '../lib/formatDuration'
import { joinNames } from '../lib/joinNames'
import { winnerHeadline } from '../lib/winnerHeadline'
import { MatchProgressionChart } from './MatchProgressionChart'
import { SunEmblem } from './SunEmblem'

const LOST_COLOR = '#d9695f'

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}

// Quiénes jugaron, debajo del nombre del equipo. En un 1 contra 1 el equipo ya
// se llama como el jugador (ver MatchSetup): ahí no se repite.
function TeamPlayers({ teamName, playerNames }: { teamName: string; playerNames: string[] }) {
  const names = joinNames(playerNames)
  return (
    <p className="text-xs opacity-70 mt-1.5 w-full text-balance wrap-break-word">{names === teamName ? '' : names}</p>
  )
}

// La tarjeta de resultado de un partido terminado: la usan tanto el resumen
// al cerrar un partido en vivo (MatchSummary) como el detalle de un partido
// ya guardado en Historial (MatchDetailScreen) — reciben los mismos datos ya
// calculados en vez de un ActiveMatch/FinishedMatch, para no acoplarse a
// ninguno de los dos formatos.
export function MatchResultCard({
  eyebrow,
  teamAName,
  teamBName,
  teamAPlayerNames,
  teamBPlayerNames,
  scoreA,
  scoreB,
  aWins,
  picaPicaPlayed,
  picaPicaTotalA,
  picaPicaTotalB,
  picaPicaRounds,
  durationSeconds,
  scoreEvents,
  actions,
}: {
  eyebrow: string
  teamAName: string
  teamBName: string
  teamAPlayerNames: string[]
  teamBPlayerNames: string[]
  scoreA: number
  scoreB: number
  aWins: boolean
  picaPicaPlayed: boolean
  picaPicaTotalA: number
  picaPicaTotalB: number
  picaPicaRounds: PicaPicaRoundResult[]
  durationSeconds: number | null
  scoreEvents: ScoreEvent[]
  // Botones que van pegados al resultado, antes del gráfico y del resto del
  // detalle, para no tener que bajar hasta el final a buscarlos.
  actions?: ReactNode
}) {
  const headline = aWins ? winnerHeadline(teamAName, teamAPlayerNames) : winnerHeadline(teamBName, teamBPlayerNames)
  const picaPicaDiff = picaPicaTotalA - picaPicaTotalB
  const picaPicaTotals = aggregatePicaPicaRounds(picaPicaRounds)
  const hasStatsRow = picaPicaPlayed || durationSeconds != null

  return (
    <>
      <div className="rounded-2xl p-5 text-center border" style={{ borderColor: 'var(--color-ember-600)' }}>
        <span
          className="inline-block px-4 py-1 rounded-full border text-[11px] font-bold tracking-widest uppercase mb-3"
          style={{ borderColor: 'rgba(203, 170, 106, 0.4)', color: 'var(--color-paper-100)' }}
        >
          {eyebrow}
        </span>
        <h2 className={`font-poster mb-4 text-balance wrap-break-word ${headline.length > 32 ? 'text-lg' : 'text-2xl'}`} style={{ color: 'var(--color-ember-500)' }}>
          {headline}
        </h2>

        {/* Las dos columnas comparten filas (subgrid): si los nombres de un
            equipo ocupan más renglones, los puntajes quedan igual a la par. */}
        <div className="relative grid grid-cols-2 gap-x-4">
          <SunEmblem className="absolute left-1/2 top-2 -translate-x-1/2 w-6 h-6" />
          <div className="row-span-4 grid grid-rows-subgrid justify-items-center min-w-0">
            <div
              className="max-w-full font-poster text-lg truncate rounded-full border px-2.5"
              style={{
                color: 'var(--color-paper-50)',
                backgroundColor: 'var(--color-wood-700)',
                borderColor: 'var(--color-ember-600)',
              }}
            >
              {teamAName}
            </div>
            <TeamPlayers teamName={teamAName} playerNames={teamAPlayerNames} />
            <div className="font-num text-5xl font-bold mt-1.5" style={{ color: 'var(--color-paper-50)' }}>
              {scoreA}
            </div>
            {aWins && (
              <span
                className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase"
                style={{ backgroundColor: 'var(--color-ember-600)', color: 'var(--color-wood-950)' }}
              >
                Ganador
              </span>
            )}
          </div>
          <div className="row-span-4 grid grid-rows-subgrid justify-items-center min-w-0">
            <div
              className="max-w-full font-poster text-lg truncate rounded-full border px-2.5"
              style={{
                color: 'var(--color-paper-50)',
                backgroundColor: 'var(--color-wood-700)',
                borderColor: 'var(--color-ember-600)',
              }}
            >
              {teamBName}
            </div>
            <TeamPlayers teamName={teamBName} playerNames={teamBPlayerNames} />
            <div className="font-num text-5xl font-bold mt-1.5" style={{ color: 'var(--color-paper-50)' }}>
              {scoreB}
            </div>
            {!aWins && (
              <span
                className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase"
                style={{ backgroundColor: 'var(--color-ember-600)', color: 'var(--color-wood-950)' }}
              >
                Ganador
              </span>
            )}
          </div>
        </div>

        {hasStatsRow && (
          <div className="flex items-center justify-center gap-5 mt-5 pt-4 border-t" style={{ borderColor: 'rgba(203, 170, 106, 0.2)' }}>
            {picaPicaPlayed && (
              <div className="text-center">
                <div className="text-[11px] opacity-60">Pica-pica</div>
                <div className="font-num text-sm font-bold mt-0.5" style={{ color: 'var(--color-ember-500)' }}>
                  {picaPicaTotalA} a {picaPicaTotalB}
                </div>
                <div
                  className="font-num text-[11px] mt-0.5"
                  style={{ color: picaPicaDiff > 0 ? 'var(--color-ember-500)' : picaPicaDiff < 0 ? LOST_COLOR : undefined, opacity: 0.7 }}
                >
                  Diferencial {signed(picaPicaDiff)}
                </div>
              </div>
            )}
            {picaPicaPlayed && durationSeconds != null && (
              <div className="w-px h-9" style={{ backgroundColor: 'rgba(203, 170, 106, 0.2)' }} />
            )}
            {durationSeconds != null && (
              <div className="text-center">
                <div className="text-[11px] opacity-60 flex items-center gap-1 justify-center">
                  <ClockIcon className="w-3 h-3" />
                  Duración
                </div>
                <div className="font-num text-sm font-bold mt-0.5" style={{ color: 'var(--color-ember-500)' }}>
                  {formatDuration(durationSeconds)}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {actions}

      <MatchProgressionChart
        teamAName={teamAName}
        teamBName={teamBName}
        scoreEvents={scoreEvents}
        durationSeconds={durationSeconds}
      />

      {picaPicaTotals.length > 0 && (
        <div className="rounded-2xl p-4 border" style={{ borderColor: 'rgba(203, 170, 106, 0.25)' }}>
          <h3 className="font-poster text-lg mb-3 text-center" style={{ color: 'var(--color-ember-500)' }}>
            Mano a mano
          </h3>
          <div className="space-y-2">
            {picaPicaTotals.map((d, j) => {
              const aWon = d.scoreA > d.scoreB
              const bWon = d.scoreB > d.scoreA
              return (
                <div
                  key={j}
                  className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm rounded-xl px-3 py-2"
                  style={{ backgroundColor: 'rgba(0, 0, 0, 0.15)' }}
                >
                  <span
                    className="truncate text-right"
                    style={{ color: aWon ? 'var(--color-ember-500)' : 'var(--color-paper-100)', fontWeight: aWon ? 700 : 400 }}
                  >
                    {d.aName}
                  </span>
                  <span className="font-num shrink-0 opacity-70 px-1">
                    {d.scoreA} - {d.scoreB}
                  </span>
                  <span
                    className="truncate text-left"
                    style={{ color: bWon ? 'var(--color-ember-500)' : 'var(--color-paper-100)', fontWeight: bWon ? 700 : 400 }}
                  >
                    {d.bName}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}
