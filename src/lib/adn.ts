import type { FinishedMatch, ScoreEvent } from '../types'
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
  self: string
  other: (name: string) => string
}

export const GENES: Record<GeneId, Gene> = {
  remontada: {
    name: 'Remontada',
    color: '#f08a3c',
    title: 'Último fósforo',
    self: 'Cuando los demás ya cuentan los puntos, recién ahí empezás a jugar.',
    other: () => 'Cuando los demás ya cuentan los puntos, recién ahí empieza a jugar.',
  },
  batacazo: {
    name: 'Batacazo',
    color: '#6fb1f5',
    title: 'Matagigantes',
    self: 'Cuanto mejor es el de enfrente, mejor jugás.',
    other: () => 'Cuanto mejor es el de enfrente, mejor juega.',
  },
  final: {
    name: 'Final apretado',
    color: '#f0cb62',
    title: 'Pulso de acero',
    self: 'Con el partido ahí nomás, no te tiembla la mano.',
    other: () => 'Con el partido ahí nomás, no le tiembla la mano.',
  },
  paliza: {
    name: 'Paliza',
    color: '#6fc49a',
    title: 'Aplanadora',
    self: 'Vos no ganás: pasás por arriba.',
    other: () => 'No gana: pasa por arriba.',
  },
  mano: {
    name: 'Mano a mano',
    color: '#ef6a5a',
    title: 'Mano brava',
    self: 'De a uno no te gana nadie. Bueno, casi nadie.',
    other: () => 'De a uno no le gana nadie. Bueno, casi nadie.',
  },
  mesa: {
    name: 'Mesa',
    color: '#f5e8cc',
    title: 'Pata de la mesa',
    self: 'Ganes o pierdas, sin vos la mesa renguea.',
    other: (name) => `Gane o pierda, sin ${name} la mesa renguea.`,
  },
}

// Si dos empatan, gana el que está antes: del más raro al más común.
const GENE_ORDER = Object.keys(GENES) as GeneId[]

// La duración se guarda desde el 23/11/2026. A los partidos de antes se les
// pone 1 h 15: en el grupo duran entre 1 hora y 1 hora y media.
const MISSING_DURATION = 75 * 60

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

export interface Adn {
  played: number
  seconds: number
  // Hay partidos sin duración, contados con MISSING_DURATION: es aproximado.
  secondsEstimated: boolean
  partner: { name: string; played: number; won: number } | null
  victim: { name: string; played: number; won: number } | null
  nemesis: { name: string; played: number; lost: number } | null
  picaPica: { played: number; won: number; drawn: number; lost: number } | null
  comeback: AdnComeback | null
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

export function computeAdn(matches: FinishedMatch[], userId: string): Adn | null {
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
    played: matches.length,
    seconds: matches.reduce((sum, m) => sum + (m.duration_seconds || MISSING_DURATION), 0),
    secondsEstimated: matches.some((m) => !m.duration_seconds),
    partner: best(tallyPeople(matches, userId, 'partners'), won),
    victim: best(rivals, won),
    nemesis: nemesis && { name: nemesis.name, played: nemesis.played, lost: nemesis.played - nemesis.won },
    picaPica: picaPica.played >= MIN_WITH ? picaPica : null,
    comeback,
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
