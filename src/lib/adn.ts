import type { FinishedMatch, ScoreEvent } from '../types'
import { MISSING_DURATION_SECONDS } from '../../api/_lib/matchDuration'
import { INITIAL_ELO } from '../../api/_lib/elo'
import { seasonYearOf, toArgentina } from '../../api/_lib/seasonYear'
import { hash } from './adnPhrases'
import { computePicaPicaMatchRecord } from '../components/PlayerStats'

// "Tu ADN": cómo juega alguien al truco, calculado en el celular con los
// mismos partidos que ya trae el perfil. No se guarda nada.

export const ADN_MIN_MATCHES = 5

export type GeneId = 'remontada' | 'mano' | 'final' | 'paliza' | 'batacazo' | 'mesa'

export interface Gene {
  name: string
  color: string
  // El título que le toca a quien lo tiene más alto que los demás.
  title: string
}

export const GENES: Record<GeneId, Gene> = {
  remontada: {
    name: 'Remontada',
    color: '#f08a3c',
    title: 'Último fósforo',
  },
  batacazo: {
    name: 'Batacazo',
    color: '#6fb1f5',
    title: 'Matagigantes',
  },
  final: {
    name: 'Final apretado',
    color: '#f0cb62',
    title: 'Pulso de acero',
  },
  paliza: {
    name: 'Paliza',
    color: '#6fc49a',
    title: 'Aplanadora',
  },
  mano: {
    name: 'Mano a mano',
    color: '#ef6a5a',
    title: 'Mano brava',
  },
  mesa: {
    name: 'Mesa',
    color: '#f5e8cc',
    title: 'Pata de la mesa',
  },
}

// Si dos empatan, gana el que está antes: del más raro al más común.
const GENE_ORDER = Object.keys(GENES) as GeneId[]

const COMEBACK_MIN = 7
const CLOSE_MAX = 3
const BLOWOUT_MAX = 15
const UPSET_MIN_GAP = 40

// Una remontada, un final apretado, una paliza o un batacazo pasan cada tanto
// (más o menos 1 de cada 10 partidos). Ganar el mano a mano del pica-pica pasa
// casi partido por medio, y partidos sin nada especial son la mayoría: si
// valieran lo mismo, casi todo el grupo tendría el mismo título.
const WEIGHT: Record<GeneId, number> = { remontada: 1, batacazo: 1, final: 1, paliza: 1, mano: 0.25, mesa: 0.15 }

export interface MixEntry {
  gene: GeneId
  pct: number
}

export interface AdnComeback {
  match: FinishedMatch
  side: 'A' | 'B'
  mine: number
  theirs: number
  // En qué momento del partido iba peor, para marcarlo en el gráfico.
  atSeconds: number
}

// La pantalla propia: lo que más se destaca de esta persona.
export type AdnOwn =
  | { kind: 'racha'; count: number }
  // played y won van de lunes a domingo; day es el índice del que se destaca.
  | { kind: 'dia'; day: number; played: number[]; won: number[] }
  | { kind: 'largo'; minutes: number; won: boolean; rivals: string[] }
  | { kind: 'goleada'; mine: number; theirs: number; rivals: string[] }
  | { kind: 'gente'; names: string[] }

// El primer partido: con quién, contra quién y cómo salió.
export interface AdnFirst {
  playedAt: string
  won: boolean
  mine: number
  theirs: number
  partners: string[]
  rivals: string[]
}

// El Elo más alto al que llegó. El Elo arranca de nuevo cada temporada, así que
// la curva y el "hoy" son los de la temporada en la que lo logró.
export interface AdnPeak {
  elo: number
  playedAt: string
  won: boolean
  rivals: string[]
  season: number
  // La temporada todavía se está jugando: el último valor es el de hoy.
  current: boolean
  last: number
  // El Elo con el que arrancó y el que le quedó después de cada partido.
  curve: number[]
  peakIndex: number
}

// El resultado promedio cuando gana y cuando pierde.
export interface AdnScores {
  won: { mine: number; theirs: number } | null
  lost: { mine: number; theirs: number } | null
}

export interface Adn {
  first: AdnFirst
  peak: AdnPeak | null
  scores: AdnScores
  played: number
  won: number
  // El día de la semana que más juega (0 = lunes). null si no hay uno claro.
  busyDay: number | null
  seconds: number
  // Hay partidos sin duración, contados con MISSING_DURATION_SECONDS: es aproximado.
  secondsEstimated: boolean
  partner: { name: string; played: number; won: number } | null
  victim: { name: string; played: number; won: number } | null
  nemesis: { name: string; played: number; lost: number } | null
  picaPica: { played: number; won: number; drawn: number; lost: number } | null
  comeback: AdnComeback | null
  // Lo que más se destaca, hasta dos cosas.
  own: AdnOwn[]
  mix: MixEntry[]
  top: GeneId
}

const sideOf = (m: FinishedMatch, userId: string): 'A' | 'B' => (m.team_a_player_ids.includes(userId) ? 'A' : 'B')

// El peor momento de un lado: cuándo estuvo abajo por más puntos. null si el
// punto a punto falta o no da el resultado final (partidos viejos).
export function worstMoment(
  m: Pick<FinishedMatch, 'score_events' | 'score_a' | 'score_b'>,
  side: 'A' | 'B',
): { mine: number; theirs: number; atSeconds: number } | null {
  const total = { A: 0, B: 0 }
  let worst: { mine: number; theirs: number; atSeconds: number } | null = null
  const rival = side === 'A' ? 'B' : 'A'
  for (const e of m.score_events as ScoreEvent[]) {
    total[e.team] += e.delta
    if (total[rival] > total[side] && (!worst || total[rival] - total[side] >= worst.theirs - worst.mine)) {
      worst = { mine: total[side], theirs: total[rival], atSeconds: e.atSeconds }
    }
  }
  if (total.A !== m.score_a || total.B !== m.score_b) return null
  return worst
}

// Cuánto más Elo tenía el equipo de enfrente (en promedio) antes de jugar.
function rivalEloGap(m: FinishedMatch, side: 'A' | 'B'): number | null {
  const before = new Map(m.elo.map((r) => [r.user_id, r.elo_before]))
  const average = (ids: string[]) => {
    const values = ids.map((id) => before.get(id))
    if (values.length === 0 || values.some((v) => v === undefined)) return null
    return (values as number[]).reduce((a, b) => a + b, 0) / values.length
  }
  const a = average(m.team_a_player_ids)
  const b = average(m.team_b_player_ids)
  if (a === null || b === null) return null
  return side === 'A' ? b - a : a - b
}

export function matchGenes(m: FinishedMatch, userId: string): GeneId[] {
  const side = sideOf(m, userId)
  const genes: GeneId[] = []
  if (m.winner === side) {
    const mine = side === 'A' ? m.score_a : m.score_b
    const theirs = side === 'A' ? m.score_b : m.score_a
    const worst = worstMoment(m, side)
    if (worst && worst.theirs - worst.mine >= COMEBACK_MIN) genes.push('remontada')
    if ((rivalEloGap(m, side) ?? 0) >= UPSET_MIN_GAP) genes.push('batacazo')
    if (mine - theirs <= CLOSE_MAX) genes.push('final')
    if (theirs <= BLOWOUT_MAX) genes.push('paliza')
  }
  if (computePicaPicaMatchRecord([m], userId).won > 0) genes.push('mano')
  return genes.length > 0 ? genes : ['mesa']
}

// Porcentajes enteros que siempre suman 100: lo que se pierde al redondear va
// a los que quedaron más cerca del entero siguiente.
export function toPercentages(points: Record<GeneId, number>): MixEntry[] {
  const total = GENE_ORDER.reduce((sum, g) => sum + points[g], 0)
  if (total <= 0) return []
  const rows = GENE_ORDER.map((gene) => {
    const exact = (points[gene] / total) * 100
    return { gene, exact, pct: Math.floor(exact) }
  })
  const missing = 100 - rows.reduce((sum, r) => sum + r.pct, 0)
  const byRemainder = [...rows].sort((a, b) => b.exact - b.pct - (a.exact - a.pct))
  for (let i = 0; i < missing; i++) byRemainder[i].pct += 1
  return rows
    .filter((r) => r.pct > 0)
    .sort((a, b) => b.exact - a.exact)
    .map(({ gene, pct }) => ({ gene, pct }))
}

interface Record3 {
  name: string
  played: number
  won: number
}

function tallyPeople(matches: FinishedMatch[], userId: string, who: 'partners' | 'rivals'): Record3[] {
  const people = new Map<string, Record3>()
  for (const m of matches) {
    const side = sideOf(m, userId)
    const team = who === 'partners' ? side : side === 'A' ? 'B' : 'A'
    const ids = team === 'A' ? m.team_a_player_ids : m.team_b_player_ids
    const names = team === 'A' ? m.team_a_player_names : m.team_b_player_names
    ids.forEach((id, i) => {
      if (id === userId) return
      // Los partidos vienen del más nuevo al más viejo: queda el nombre actual.
      const p = people.get(id) ?? { name: names[i], played: 0, won: 0 }
      p.played += 1
      if (m.winner === side) p.won += 1
      people.set(id, p)
    })
  }
  return [...people.values()]
}

// Hacen falta al menos 3 partidos con alguien, y que el saldo esté a favor de
// lo que se cuenta: nadie es "tu cliente" por haberle ganado una vez.
const MIN_WITH = 3

function best(people: Record3[], score: (p: Record3) => number): Record3 | null {
  const sorted = people.filter((p) => p.played >= MIN_WITH && score(p) > 0).sort((a, b) => score(b) - score(a) || b.played - a.played)
  return sorted[0] ?? null
}

// Una duración más larga que esto es un partido que quedó abierto.
const LONGEST_REAL_MINUTES = 300

const rivalNames = (m: FinishedMatch, side: 'A' | 'B') => (side === 'A' ? m.team_b_player_names : m.team_a_player_names)

function myScore(m: FinishedMatch, side: 'A' | 'B') {
  return side === 'A' ? { mine: m.score_a, theirs: m.score_b } : { mine: m.score_b, theirs: m.score_a }
}

// Los partidos vienen en cualquier orden: acá hace falta del más viejo al más nuevo.
const byDate = (matches: FinishedMatch[]) => [...matches].sort((a, b) => Date.parse(a.played_at) - Date.parse(b.played_at))

function computeFirst(matches: FinishedMatch[], userId: string): AdnFirst {
  const m = byDate(matches)[0]
  const side = sideOf(m, userId)
  const ids = side === 'A' ? m.team_a_player_ids : m.team_b_player_ids
  const names = side === 'A' ? m.team_a_player_names : m.team_b_player_names
  return {
    playedAt: m.played_at,
    won: m.winner === side,
    ...myScore(m, side),
    partners: names.filter((_, i) => ids[i] !== userId),
    rivals: rivalNames(m, side),
  }
}

// Con menos partidos que estos en una temporada la curva no dice nada.
const PEAK_MIN_MATCHES = 5

export function computePeak(matches: FinishedMatch[], userId: string, now: Date): AdnPeak | null {
  const seasons = new Map<number, { m: FinishedMatch; before: number; after: number }[]>()
  for (const m of byDate(matches)) {
    const row = m.elo.find((r) => r.user_id === userId)
    if (!row) continue
    const year = seasonYearOf(m.played_at)
    seasons.set(year, [...(seasons.get(year) ?? []), { m, before: row.elo_before, after: row.elo_after }])
  }
  let peak: AdnPeak | null = null
  for (const [season, rows] of seasons) {
    if (rows.length < PEAK_MIN_MATCHES) continue
    const top = rows.reduce((a, b) => (b.after > a.after ? b : a))
    // Quien nunca pasó el Elo con el que se arranca no tuvo su momento todavía.
    if (top.after <= INITIAL_ELO || (peak && top.after <= peak.elo)) continue
    const side = sideOf(top.m, userId)
    peak = {
      elo: Math.round(top.after),
      playedAt: top.m.played_at,
      won: top.m.winner === side,
      rivals: rivalNames(top.m, side),
      season,
      current: season === seasonYearOf(now),
      last: Math.round(rows[rows.length - 1].after),
      curve: [rows[0].before, ...rows.map((r) => r.after)],
      peakIndex: rows.indexOf(top) + 1,
    }
  }
  return peak
}

export function computeScores(matches: FinishedMatch[], userId: string): AdnScores {
  const average = (win: boolean) => {
    const scores = matches.filter((m) => (m.winner === sideOf(m, userId)) === win).map((m) => myScore(m, sideOf(m, userId)))
    if (scores.length < MIN_WITH) return null
    const mean = (key: 'mine' | 'theirs') => Math.round(scores.reduce((sum, s) => sum + s[key], 0) / scores.length)
    return { mine: mean('mine'), theirs: mean('theirs') }
  }
  return { won: average(true), lost: average(false) }
}

export const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos']

const weekday = (date: string) => (toArgentina(date).getUTCDay() + 6) % 7

function computeBusyDay(matches: FinishedMatch[]): number | null {
  const played = [0, 0, 0, 0, 0, 0, 0]
  for (const m of matches) played[weekday(m.played_at)] += 1
  const top = Math.max(...played)
  return top >= MIN_WITH && played.filter((n) => n === top).length === 1 ? played.indexOf(top) : null
}

// Junta lo que se destaca y elige lo más raro, hasta dos cosas distintas. Cada puntaje está puesto para
// que 1 sea "ya llama la atención": lo que no llega, no compite.
export function computeOwn(matches: FinishedMatch[], userId: string): AdnOwn[] {
  const found: { own: AdnOwn; score: number }[] = []

  let streak = 0
  let bestStreak = 0
  const played = [0, 0, 0, 0, 0, 0, 0]
  const won = [0, 0, 0, 0, 0, 0, 0]
  let longest: FinishedMatch | null = null
  let rout: FinishedMatch | null = null
  const loserScore = (m: FinishedMatch) => Math.min(m.score_a, m.score_b)
  for (const m of byDate(matches)) {
    const win = m.winner === sideOf(m, userId)
    streak = win ? streak + 1 : 0
    bestStreak = Math.max(bestStreak, streak)
    const day = weekday(m.played_at)
    played[day] += 1
    if (win) won[day] += 1
    const minutes = (m.duration_seconds ?? 0) / 60
    if (minutes <= LONGEST_REAL_MINUTES && minutes > (longest?.duration_seconds ?? 0) / 60) longest = m
    if (win && (!rout || loserScore(m) < loserScore(rout))) rout = m
  }

  if (bestStreak >= 5) found.push({ own: { kind: 'racha', count: bestStreak }, score: bestStreak / 5 })

  // Un día en el que gana bastante más que en los otros.
  const overall = won.reduce((a, b) => a + b, 0) / matches.length
  played.forEach((n, day) => {
    const lift = n > 0 ? won[day] / n - overall : 0
    if (n >= 5 && won[day] / n >= 0.6 && lift >= 0.15) found.push({ own: { kind: 'dia', day, played, won }, score: 0.85 + lift * 2 })
  })

  if (longest) {
    const minutes = Math.round(longest.duration_seconds! / 60)
    const side = sideOf(longest, userId)
    // Con 6 en la mesa, el mismo partido les puede tocar a 6: pesa menos.
    if (minutes >= 110)
      found.push({ own: { kind: 'largo', minutes, won: longest.winner === side, rivals: rivalNames(longest, side) }, score: minutes / 150 })
  }

  if (rout && loserScore(rout) <= 8) {
    const side = sideOf(rout, userId)
    const own: AdnOwn = { kind: 'goleada', mine: Math.max(rout.score_a, rout.score_b), theirs: loserScore(rout), rivals: rivalNames(rout, side) }
    found.push({ own, score: 1 + (8 - own.theirs) / 10 })
  }

  // La tiene casi todo el que juega seguido: queda para cuando no hay otra cosa.
  const partners = tallyPeople(matches, userId, 'partners').sort((a, b) => b.played - a.played)
  if (found.length === 0 && partners.length >= 8) return [{ kind: 'gente', names: partners.map((p) => p.name) }]

  // Un empujoncito propio de cada uno, para que dos parecidos no caigan
  // siempre en lo mismo.
  const nudge = (kind: string) => (hash(`${kind}:${userId}`) % 100) / 250
  found.sort((a, b) => b.score + nudge(b.own.kind) - (a.score + nudge(a.own.kind)))
  // Puede destacarse en dos días de la semana: cuenta uno solo.
  return found.filter((f, i) => found.findIndex((g) => g.own.kind === f.own.kind) === i).slice(0, 2).map((f) => f.own)
}

export function computeAdn(matches: FinishedMatch[], userId: string, now = new Date()): Adn | null {
  if (matches.length < ADN_MIN_MATCHES) return null

  const points: Record<GeneId, number> = { remontada: 0, batacazo: 0, final: 0, paliza: 0, mano: 0, mesa: 0 }
  let comeback: AdnComeback | null = null
  for (const m of matches) {
    const genes = matchGenes(m, userId)
    for (const g of genes) points[g] += WEIGHT[g] / genes.length
    if (genes.includes('remontada')) {
      const side = sideOf(m, userId)
      const worst = worstMoment(m, side)
      if (worst && (!comeback || worst.theirs - worst.mine > comeback.theirs - comeback.mine)) comeback = { match: m, side, ...worst }
    }
  }
  const mix = toPercentages(points)

  const won = (p: Record3) => p.won - (p.played - p.won)
  const rivals = tallyPeople(matches, userId, 'rivals')
  const nemesis = best(rivals, (p) => -won(p))
  const picaPica = computePicaPicaMatchRecord(matches, userId)

  return {
    first: computeFirst(matches, userId),
    peak: computePeak(matches, userId, now),
    scores: computeScores(matches, userId),
    played: matches.length,
    won: matches.filter((m) => m.winner === sideOf(m, userId)).length,
    busyDay: computeBusyDay(matches),
    seconds: matches.reduce((sum, m) => sum + (m.duration_seconds || MISSING_DURATION_SECONDS), 0),
    secondsEstimated: matches.some((m) => !m.duration_seconds),
    partner: best(tallyPeople(matches, userId, 'partners'), won),
    victim: best(rivals, won),
    nemesis: nemesis && { name: nemesis.name, played: nemesis.played, lost: nemesis.played - nemesis.won },
    picaPica: picaPica.played >= MIN_WITH ? picaPica : null,
    comeback,
    own: computeOwn(matches, userId),
    mix,
    top: mix[0].gene,
  }
}

export interface AdnVersus {
  against: { won: number; lost: number }
  together: { played: number; won: number }
}

// Cómo les va a quien mira (viewerId) y al dueño del perfil, a partir de los
// partidos de este último. null si nunca coincidieron en una mesa.
export function computeVersus(matches: FinishedMatch[], ownerId: string, viewerId: string): AdnVersus | null {
  const against = { won: 0, lost: 0 }
  const together = { played: 0, won: 0 }
  for (const m of matches) {
    const inA = m.team_a_player_ids.includes(viewerId)
    if (!inA && !m.team_b_player_ids.includes(viewerId)) continue
    const won = m.winner === (inA ? 'A' : 'B')
    if (sideOf(m, ownerId) === (inA ? 'A' : 'B')) {
      together.played += 1
      if (won) together.won += 1
    } else if (won) against.won += 1
    else against.lost += 1
  }
  return against.won + against.lost + together.played > 0 ? { against, together } : null
}

// Las 8 cabecitas de cada vuelta de la hélice, repartidas según la mezcla e
// intercaladas para que no queden todas las del mismo color juntas.
export function helixColors(mix: MixEntry[]): string[] {
  const credit = mix.map((m) => ({ ...m, credit: 0 }))
  return Array.from({ length: 8 }, () => {
    for (const c of credit) c.credit += c.pct
    const next = credit.reduce((a, b) => (b.credit > a.credit ? b : a))
    next.credit -= 100
    return GENES[next.gene].color
  })
}
