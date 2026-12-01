import { useState } from 'react'
import type { ReactNode } from 'react'
import type { FinishedMatch } from '../types'
import type { EloTier as Tier } from '../../api/_lib/elo'
import { EloEvolutionChart } from './EloEvolutionChart'
import { currentElo, peakElo, type EloEvolutionPoint } from '../lib/eloEvolution'
import { ChevronRightIcon, FlameIcon } from './icons'

function isMyDuel(
  duel: { aId?: string; bId?: string; aName: string; bName: string },
  userId: string,
  aIdx: number,
  bIdx: number,
  teamANames: string[],
  teamBNames: string[],
): 'A' | 'B' | null {
  const isA = duel.aId !== undefined ? duel.aId === userId : aIdx !== -1 && duel.aName === teamANames[aIdx]
  const isB = duel.bId !== undefined ? duel.bId === userId : bIdx !== -1 && duel.bName === teamBNames[bIdx]
  if (isA) return 'A'
  if (isB) return 'B'
  return null
}

// Los duelos guardados antes de que empezáramos a persistir aId/bId no
// tienen el id del rival, solo su nombre de aquel momento. Pero el partido
// en sí SIEMPRE guardó la lista completa de sus jugadores con id y nombre
// juntos (team_a_player_ids/names), así que no hace falta adivinar quién se
// llama así hoy (eso sí podría pisar a otra persona si el nombre quedó
// libre y alguien más lo tomó después): alcanza con buscar ese nombre
// dentro de la lista de jugadores de ESE MISMO partido, que nunca cambia.
function resolveRivalId(rivalId: string | undefined, rivalName: string, rivalIds: string[], rivalNames: string[]): string | undefined {
  if (rivalId !== undefined) return rivalId
  const idx = rivalNames.indexOf(rivalName)
  return idx !== -1 ? rivalIds[idx] : undefined
}

// A nivel PARTIDO (no duelo): si jugaste pica-pica una sola vez en ese
// partido, es lo mismo; si entraste varias veces en el mismo partido, suma
// todos tus duelos de ESE partido y el resultado neto decide si ese partido
// fue ganado, empatado o perdido en el pica-pica. Un duelo en 0 a 0 no
// cuenta (entrar y cerrar sin sumar nada).
export function computePicaPicaMatchRecord(
  matches: FinishedMatch[],
  userId: string,
): { played: number; won: number; drawn: number; lost: number } {
  let won = 0
  let drawn = 0
  let lost = 0
  for (const m of matches) {
    const aIdx = m.team_a_player_ids.indexOf(userId)
    const bIdx = m.team_b_player_ids.indexOf(userId)
    let myTotal = 0
    let rivalTotal = 0
    let playedAny = false
    for (const round of m.pica_pica_rounds) {
      for (const duel of round.duels) {
        const side = isMyDuel(duel, userId, aIdx, bIdx, m.team_a_player_names, m.team_b_player_names)
        if (!side) continue
        if (duel.scoreA === 0 && duel.scoreB === 0) continue
        playedAny = true
        myTotal += side === 'A' ? duel.scoreA : duel.scoreB
        rivalTotal += side === 'A' ? duel.scoreB : duel.scoreA
      }
    }
    if (!playedAny) continue
    if (myTotal > rivalTotal) won += 1
    else if (myTotal < rivalTotal) lost += 1
    else drawn += 1
  }
  return { played: won + drawn + lost, won, drawn, lost }
}

export interface PicaPicaDuelEntry {
  matchId: string
  playedAt: string
  // Puede faltar si ni el duelo guardó el id (partido viejo) ni se pudo
  // resolver buscando el nombre en la lista de jugadores de ese partido
  // (no debería pasar, pero por las dudas se sigue pudiendo agrupar por
  // nombre como antes).
  rivalId?: string
  rivalName: string
  myScore: number
  rivalScore: number
}

// El detalle duelo por duelo (no por partido), para cuando se despliega la
// tarjeta: un mismo partido puede aparecer más de una vez acá si se jugó
// pica-pica más de una vez en él.
export function listPicaPicaDuels(matches: FinishedMatch[], userId: string): PicaPicaDuelEntry[] {
  const entries: PicaPicaDuelEntry[] = []
  for (const m of matches) {
    const aIdx = m.team_a_player_ids.indexOf(userId)
    const bIdx = m.team_b_player_ids.indexOf(userId)
    for (const round of m.pica_pica_rounds) {
      for (const duel of round.duels) {
        const side = isMyDuel(duel, userId, aIdx, bIdx, m.team_a_player_names, m.team_b_player_names)
        if (!side) continue
        if (duel.scoreA === 0 && duel.scoreB === 0) continue
        const rivalId =
          side === 'A'
            ? resolveRivalId(duel.bId, duel.bName, m.team_b_player_ids, m.team_b_player_names)
            : resolveRivalId(duel.aId, duel.aName, m.team_a_player_ids, m.team_a_player_names)
        entries.push({
          matchId: m.id,
          playedAt: m.played_at,
          rivalId,
          rivalName: side === 'A' ? duel.bName : duel.aName,
          myScore: side === 'A' ? duel.scoreA : duel.scoreB,
          rivalScore: side === 'A' ? duel.scoreB : duel.scoreA,
        })
      }
    }
  }
  return entries
}

// Los duelos de un rival puntual (id conocido), para el cara a cara de
// pica-pica entre dos personas específicas (PlayerProfileScreen). Si el
// duelo no pudo resolver el id del rival (caso raro, ver PicaPicaDuelEntry),
// cae al nombre como antes.
export function filterPicaPicaDuelsAgainst(duels: PicaPicaDuelEntry[], rivalId: string, rivalName: string): PicaPicaDuelEntry[] {
  return duels.filter((d) => (d.rivalId !== undefined ? d.rivalId === rivalId : d.rivalName === rivalName))
}

// Mismo criterio que computePicaPicaMatchRecord (a nivel PARTIDO: si jugaste
// pica-pica contra este rival más de una vez en el mismo partido, suma esos
// duelos y el neto decide si ese partido fue ganado/empatado/perdido), pero a
// partir de una lista de duelos ya filtrada a un rival puntual (ver
// filterPicaPicaDuelsAgainst) en vez de recorrer los partidos de nuevo. Para
// el cara a cara del perfil: "jugamos pica-pica en 3 partidos" es un dato
// distinto, y más esperable, que "jugamos 15 duelos" cuando hay rondas con
// varios duelos por partido.
export function computePicaPicaMatchRecordFromDuels(duels: PicaPicaDuelEntry[]): {
  played: number
  won: number
  drawn: number
  lost: number
} {
  const byMatch = new Map<string, { my: number; rival: number }>()
  for (const d of duels) {
    const entry = byMatch.get(d.matchId) ?? { my: 0, rival: 0 }
    entry.my += d.myScore
    entry.rival += d.rivalScore
    byMatch.set(d.matchId, entry)
  }
  let won = 0
  let drawn = 0
  let lost = 0
  for (const { my, rival } of byMatch.values()) {
    if (my > rival) won += 1
    else if (my < rival) lost += 1
    else drawn += 1
  }
  return { played: won + drawn + lost, won, drawn, lost }
}

// Suma de (mis puntos - los del rival) en cada duelo: el diferencial total
// de puntos de pica-pica, que no es lo mismo que el récord de ganados/
// empatados/perdidos (un duelo ganado 5-4 pesa menos acá que uno ganado 5-0).
export function computePicaPicaPointDiff(duels: PicaPicaDuelEntry[]): number {
  return duels.reduce((sum, d) => sum + (d.myScore - d.rivalScore), 0)
}

export interface PicaPicaRivalStat {
  // Puede faltar en duelos muy viejos sin id guardado: ahí no se puede
  // enlazar a su perfil, pero sí mostrar sus estadísticas igual.
  rivalId?: string
  name: string
  played: number
  won: number
  drawn: number
  lost: number
  pointDiff: number
}

// Por duelo (no por partido, a diferencia de computePicaPicaMatchRecord):
// agrupa los duelos de pica-pica por rival, para el desglose "contra cada
// rival" de la pestaña de Pica-Pica. Agrupa por id (no por nombre, para no
// separar a alguien que se renombró en dos entradas distintas) y cae al
// nombre solo si no se pudo resolver el id (ver PicaPicaDuelEntry).
export function computePicaPicaRivalStats(duels: PicaPicaDuelEntry[]): PicaPicaRivalStat[] {
  const map = new Map<string, PicaPicaRivalStat>()
  for (const d of duels) {
    const key = d.rivalId ?? d.rivalName
    // El primero en aparecer es el más reciente (los partidos llegan del más
    // nuevo al más viejo), así que si hubo un renombre el nombre que queda
    // es el actual.
    const entry = map.get(key) ?? { rivalId: d.rivalId, name: d.rivalName, played: 0, won: 0, drawn: 0, lost: 0, pointDiff: 0 }
    entry.played += 1
    entry.pointDiff += d.myScore - d.rivalScore
    if (d.myScore > d.rivalScore) entry.won += 1
    else if (d.myScore < d.rivalScore) entry.lost += 1
    else entry.drawn += 1
    map.set(key, entry)
  }
  return Array.from(map.values())
}

// Mismo agrupado por rival que computePicaPicaRivalStats, pero a nivel
// PARTIDO en vez de por duelo: si jugaste pica-pica varias veces en un mismo
// partido contra la misma persona, cuenta como un solo resultado (el neto de
// esas rondas decide), no como varios duelos sueltos. El diferencial de
// puntos no cambia entre una vista y la otra (es la misma suma total, solo
// cambia cómo se cuenta ganados/empatados/perdidos).
export function computePicaPicaRivalMatchStats(duels: PicaPicaDuelEntry[]): PicaPicaRivalStat[] {
  const byRival = new Map<string, PicaPicaDuelEntry[]>()
  for (const d of duels) {
    const key = d.rivalId ?? d.rivalName
    const list = byRival.get(key)
    if (list) list.push(d)
    else byRival.set(key, [d])
  }
  return Array.from(byRival.values()).map((rivalDuels) => {
    const { played, won, drawn, lost } = computePicaPicaMatchRecordFromDuels(rivalDuels)
    // El primero en aparecer es el más reciente (ver computePicaPicaRivalStats).
    return {
      rivalId: rivalDuels[0].rivalId,
      name: rivalDuels[0].rivalName,
      played,
      won,
      drawn,
      lost,
      pointDiff: computePicaPicaPointDiff(rivalDuels),
    }
  })
}

// Separada del componente para poder testearla sin armar un match real: para
// cada rival (identificado por id, no por nombre, para no separar a alguien
// que se renombró en dos entradas distintas) suma cuántas veces jugó en el
// equipo contrario y cuántas de esas le ganó o le perdió.
export function computeRivalStats(matches: FinishedMatch[], userId: string) {
  const rivals = new Map<string, { name: string; wins: number; losses: number }>()
  for (const m of matches) {
    const onA = m.team_a_player_ids.includes(userId)
    const won = (onA && m.winner === 'A') || (!onA && m.winner === 'B')
    const oppIds = onA ? m.team_b_player_ids : m.team_a_player_ids
    const oppNames = onA ? m.team_b_player_names : m.team_a_player_names
    oppIds.forEach((id, i) => {
      // El nombre puede haber cambiado entre partidos (renombre): nos
      // quedamos con el primero que aparece, que es el más reciente porque
      // useMatches trae los partidos ordenados del más nuevo al más viejo.
      if (!rivals.has(id)) rivals.set(id, { name: oppNames[i], wins: 0, losses: 0 })
      const r = rivals.get(id)!
      if (won) r.wins++
      else r.losses++
    })
  }
  let best: { name: string; wins: number } | null = null
  let worst: { name: string; losses: number } | null = null
  for (const r of rivals.values()) {
    if (r.wins > 0 && (!best || r.wins > best.wins)) best = { name: r.name, wins: r.wins }
    if (r.losses > 0 && (!worst || r.losses > worst.losses)) worst = { name: r.name, losses: r.losses }
  }
  return { best, worst }
}

// Record de partidos (no duelos de pica-pica) jugados por playerId en
// equipos contrarios dentro de la lista recibida — se usa junto al filtro
// "player + against" de /api/matches, que ya deja solo esos cara a cara.
export function headToHeadRecord(matches: FinishedMatch[], playerId: string): { wins: number; losses: number } {
  let wins = 0
  for (const m of matches) {
    const onA = m.team_a_player_ids.includes(playerId)
    if ((onA && m.winner === 'A') || (!onA && m.winner === 'B')) wins++
  }
  return { wins, losses: matches.length - wins }
}

export function StatBlock({ value, label, valueColor }: { value: ReactNode; label: string; valueColor?: string }) {
  return (
    <div className="flex-1 text-center">
      <div className="font-num text-2xl font-bold" style={{ color: valueColor ?? 'var(--color-paper-50)' }}>
        {value}
      </div>
      <div className="text-[11px] opacity-60 mt-0.5">{label}</div>
    </div>
  )
}

// Rojo suave usado para "perdió" en todo el resto de la app (TournamentView,
// mensajes de error).
const LOST_COLOR = '#d9695f'

const dividerStyle = { backgroundColor: 'rgba(203, 170, 106, 0.25)' }
// Un fondo apenas tintado (no solo el borde) para que cada tarjeta se note
// como un bloque propio, separado de los demás.
const blockStyle = { borderColor: 'rgba(203, 170, 106, 0.25)', backgroundColor: 'rgba(203, 170, 106, 0.04)' }

// La opacidad va incluida acá (no un "tier === N ? ... : ..." repetido en
// cada lugar que lo pinta): va bajando a medida que el tier empeora, para
// que Tier 1 brille y Tier 5 se note apagado de un vistazo.
export const TIER_STYLE: Record<Tier, { label: string; color: string; border: string; opacity: number }> = {
  1: { label: 'Tier 1', color: 'var(--color-ember-500)', border: 'var(--color-ember-600)', opacity: 1 },
  2: { label: 'Tier 2', color: 'var(--color-paper-100)', border: 'var(--color-wood-600)', opacity: 1 },
  3: { label: 'Tier 3', color: 'var(--color-paper-100)', border: 'var(--color-wood-700)', opacity: 0.85 },
  4: { label: 'Tier 4', color: 'var(--color-paper-100)', border: 'var(--color-wood-700)', opacity: 0.7 },
  5: { label: 'Tier 5', color: 'var(--color-paper-100)', border: 'var(--color-wood-800)', opacity: 0.55 },
}

// Versión chica para meter en una fila de lista (PlayersScreen, TeamPicker):
// una pastilla con borde fino (no el recuadro grande y en mayúsculas de
// TierBadge, que es para destacarlo solo, centrado).
export function TierTag({ tier }: { tier: Tier }) {
  const s = TIER_STYLE[tier]
  return (
    <span
      className="text-xs font-bold shrink-0 px-2.5 py-1 rounded-full border"
      style={{ color: s.color, borderColor: s.border, opacity: s.opacity }}
    >
      {s.label}
    </span>
  )
}

// Las mismas tarjetas de estadísticas sirven para "Mi perfil" (ProfileTab) y
// para el perfil de cualquier otro jugador (PlayerProfileScreen): reciben los
// valores ya calculados en vez de los hooks, así cada pantalla decide con qué
// id pedirlos. pronoun cambia nomás el texto de la tarjeta de rivales (vos
// vs. él/ella).
export function PlayerStatBlocks({
  played,
  won,
  streaks,
  picaPicaMatchRecord,
  picaPicaDuels,
  rivalStats,
  eloEvolution,
  pronoun,
}: {
  played: number
  won: number
  streaks: { current: number; best: number; tier: Tier; calibrating: boolean } | null
  picaPicaMatchRecord: { played: number; won: number; drawn: number; lost: number } | null
  picaPicaDuels: PicaPicaDuelEntry[] | null
  rivalStats: { best: { name: string; wins: number } | null; worst: { name: string; losses: number } | null } | null
  // null mientras no cargó el historial; lista vacía si no jugó ningún
  // partido con Elo todavía (no hay diferencia visual entre los dos: en
  // ambos casos no se muestra nada).
  eloEvolution: EloEvolutionPoint[] | null
  pronoun: 'self' | 'other'
}) {
  const [picaPicaExpanded, setPicaPicaExpanded] = useState(false)
  const pct = played > 0 ? Math.round((won / played) * 100) : 0
  const bestLabel = pronoun === 'self' ? 'Rival al que más le ganaste' : 'Rival al que más le ganó'
  const worstLabel = pronoun === 'self' ? 'Rival contra el que más perdiste' : 'Rival contra el que más perdió'
  const myElo = eloEvolution ? currentElo(eloEvolution) : null
  const myPeakElo = eloEvolution ? peakElo(eloEvolution) : null

  return (
    <div className="space-y-4">
      {/* Hero: la única tarjeta grande, con el % de victorias destacado por
          encima de los otros dos números (mismo dato, pero es el que más
          importa de un vistazo). */}
      <div className="flex rounded-2xl border py-5" style={blockStyle}>
        <StatBlock value={String(played)} label="Partidos jugados" />
        <div className="w-px" style={dividerStyle} />
        <StatBlock value={String(won)} label="Partidos ganados" />
        <div className="w-px" style={dividerStyle} />
        <StatBlock value={`${pct}%`} label="% victorias" valueColor="var(--color-ember-500)" />
      </div>

      {/* Rachas: dos tarjetas chicas lado a lado (no una sola dividida),
          para que no compitan en tamaño con la hero de arriba. */}
      {streaks && played > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border py-3" style={blockStyle}>
            <StatBlock
              value={
                streaks.current > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    {streaks.current}
                    <FlameIcon className="w-5 h-5" style={{ color: 'var(--color-ember-500)' }} />
                  </span>
                ) : (
                  '0'
                )
              }
              label="Racha actual"
            />
          </div>
          <div className="rounded-xl border py-3" style={blockStyle}>
            <StatBlock value={String(streaks.best)} label="Mejor racha" />
          </div>
        </div>
      )}

      {myElo != null && myPeakElo != null && (
        <div className="flex rounded-xl border py-3" style={blockStyle}>
          <StatBlock value={String(myElo)} label="Elo actual" valueColor="var(--color-ember-500)" />
          <div className="w-px" style={dividerStyle} />
          <StatBlock value={String(myPeakElo)} label="Pico de Elo" />
        </div>
      )}

      {eloEvolution && <EloEvolutionChart points={eloEvolution} />}

      {picaPicaMatchRecord && picaPicaMatchRecord.played > 0 && (
        <button
          type="button"
          onClick={() => setPicaPicaExpanded((v) => !v)}
          className="w-full rounded-2xl border p-4 space-y-3 text-left"
          style={blockStyle}
        >
          <div className="flex items-center justify-between">
            <span className="font-poster text-lg" style={{ color: 'var(--color-paper-50)' }}>
              Pica-Pica
            </span>
            <span className="flex items-center gap-1 text-xs font-bold" style={{ color: 'var(--color-ember-500)' }}>
              {picaPicaExpanded ? 'Ocultar duelos' : 'Ver duelos'}
              <ChevronRightIcon
                className={`w-3.5 h-3.5 transition-transform ${picaPicaExpanded ? '-rotate-90' : 'rotate-90'}`}
              />
            </span>
          </div>

          <div className="flex pt-1" style={{ borderTop: '1px solid rgba(203, 170, 106, 0.15)' }}>
            <StatBlock value={String(picaPicaMatchRecord.won)} label="Ganados" valueColor="var(--color-ember-500)" />
            <div className="w-px" style={dividerStyle} />
            <StatBlock value={String(picaPicaMatchRecord.drawn)} label="Empatados" />
            <div className="w-px" style={dividerStyle} />
            <StatBlock value={String(picaPicaMatchRecord.lost)} label="Perdidos" valueColor={LOST_COLOR} />
          </div>

          {picaPicaExpanded && picaPicaDuels && (
            <div className="flex pt-1" style={{ borderTop: '1px solid rgba(203, 170, 106, 0.15)' }}>
              <StatBlock
                value={String(picaPicaDuels.filter((d) => d.myScore > d.rivalScore).length)}
                label="Duelos ganados"
                valueColor="var(--color-ember-500)"
              />
              <div className="w-px" style={dividerStyle} />
              <StatBlock
                value={String(picaPicaDuels.filter((d) => d.myScore === d.rivalScore).length)}
                label="Duelos empatados"
              />
              <div className="w-px" style={dividerStyle} />
              <StatBlock
                value={String(picaPicaDuels.filter((d) => d.myScore < d.rivalScore).length)}
                label="Duelos perdidos"
                valueColor={LOST_COLOR}
              />
            </div>
          )}
        </button>
      )}

      {rivalStats && (rivalStats.best || rivalStats.worst) && (
        <div className="rounded-2xl border p-4 space-y-3" style={blockStyle}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm opacity-70">{bestLabel}</span>
            <span className="font-bold text-sm text-right truncate" style={{ color: 'var(--color-ember-500)' }}>
              {rivalStats.best ? `${rivalStats.best.name} · ${rivalStats.best.wins}` : '—'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm opacity-70">{worstLabel}</span>
            <span className="font-bold text-sm text-right truncate" style={{ color: 'var(--color-ember-500)' }}>
              {rivalStats.worst ? `${rivalStats.worst.name} · ${rivalStats.worst.losses}` : '—'}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
