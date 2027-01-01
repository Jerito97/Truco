// El título del ADN de cada uno, repartido entre todo el grupo. Cálculo puro,
// sin base de datos.

import { matchGenes, picaPicaResult, sideOf, worstMoment, type GeneId, type GeneMatch } from './matchGenes.js'
import { seasonYearOf } from './seasonYear.js'

export interface TitleMatch extends GeneMatch {
  played_at: string
  duration_seconds: number | null
}

// Cada título viaja con los números que lo explican.
export type AdnTitle =
  | { id: 'imbatible'; year: number; played: number }
  | { id: 'primero'; years: number[] }
  | { id: 'remontada'; count: number; most: number }
  | { id: 'batacazo' | 'final' | 'paliza' | 'racha'; count: number }
  | { id: 'mano'; won: number; played: number }
  | { id: 'yunta'; partner: string; won: number; played: number }
  | { id: 'hueso'; margin: number }
  | { id: 'infaltable'; played: number; of: number }
  | { id: 'maraton'; minutes: number }
  | { id: 'mesa'; played: number; people: number }

// Los mismos que pide el ADN para mostrarse.
const MIN_MATCHES = 5
const MIN_SAMPLE = 3
// Más largo que esto es un partido que quedó abierto.
const LONGEST_REAL_MINUTES = 300
const TARGET = 30

// Con pocos partidos cualquier cosa parece un montón: se suman estos partidos
// "promedio del grupo" a la cuenta de cada uno antes de comparar.
const CALM = 5

interface Candidate {
  title: AdnTitle
  // Lo que se compara contra el resto: un total y sobre cuántos partidos.
  sum: number
  over: number
}

// matches, del más viejo al más nuevo. firsts: quién ganó cada temporada cerrada.
export function assignTitles(matches: TitleMatch[], firsts: { year: number; userId: string }[], now = new Date()): Record<string, AdnTitle> {
  const byPlayer = new Map<string, TitleMatch[]>()
  for (const m of matches) {
    for (const id of [...m.team_a_player_ids, ...m.team_b_player_ids]) {
      const list = byPlayer.get(id)
      if (list) list.push(m)
      else byPlayer.set(id, [m])
    }
  }
  const players = [...byPlayer].filter(([, own]) => own.length >= MIN_MATCHES)
  const titles: Record<string, AdnTitle> = {}

  // Primero, lo más grande. Estos dos no compiten: los tiene todo el que los logró.
  for (const [id, own] of players) {
    const years = firsts.filter((f) => f.userId === id).map((f) => f.year).sort((a, b) => a - b)
    const top = unbeaten(own, id, now) ?? (years.length > 0 ? { id: 'primero' as const, years } : null)
    if (top) titles[id] = top
  }

  // Para los demás, en qué se despega más cada uno del resto. El promedio es el
  // de todos, también de los que ya tienen título.
  const measured = players.map(([id, own]) => ({ id, played: own.length, all: candidates(own, id, matches.length) }))
  const pairs: { id: string; played: number; title: AdnTitle; gap: number }[] = []
  for (const kind of new Set(measured.flatMap((p) => p.all.map((c) => c.title.id)))) {
    const rows = measured.flatMap((p) => p.all.filter((c) => c.title.id === kind).map((c) => ({ ...c, id: p.id, played: p.played })))
    const mean = rows.reduce((s, r) => s + r.sum, 0) / rows.reduce((s, r) => s + r.over, 0)
    const values = rows.map((r) => (r.sum + mean * CALM) / (r.over + CALM))
    const center = values.reduce((a, b) => a + b, 0) / values.length
    const spread = Math.sqrt(values.reduce((s, v) => s + (v - center) ** 2, 0) / values.length)
    rows.forEach((r, i) => {
      const gap = spread > 1e-9 ? (values[i] - center) / spread : 0
      if (!titles[r.id] && earned(r.title, gap)) pairs.push({ id: r.id, played: r.played, title: r.title, gap })
    })
  }
  pairs.sort((a, b) => b.gap - a.gap || b.played - a.played || a.id.localeCompare(b.id) || a.title.id.localeCompare(b.title.id))

  // Van de mayor a menor diferencia: cada título es para quien más lo merece de
  // los que no tienen uno mejor, y los que quedan al final eligen de lo que hay.
  const holder = new Map<string, string>()
  const give = (id: string, title: AdnTitle) => {
    titles[id] = title
    holder.set(title.id, id)
  }
  for (const { id, title } of pairs) if (!titles[id] && !holder.has(title.id)) give(id, title)

  // Si a alguien no le quedó ninguno libre, se fija si quien tiene el suyo puede
  // pasar a otro: mejor eso que dos iguales.
  const findFor = (id: string, tried: Set<string>): boolean =>
    pairs.some(({ id: who, title }) => {
      if (who !== id || tried.has(title.id)) return false
      tried.add(title.id)
      const current = holder.get(title.id)
      if (current !== undefined && !findFor(current, tried)) return false
      give(id, title)
      return true
    })
  const left = players.filter(([id]) => !titles[id] && !findFor(id, new Set())).sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0]))

  // Ya no hay más: uno se lleva el de la mesa y los demás repiten el que menos
  // gente tenga de los que les corresponden.
  const uses = new Map([...holder.keys()].map((id) => [id, 1]))
  left.forEach(([id, own], i) => {
    const mine = pairs.filter((p) => p.id === id).map((p) => p.title)
    const fewest = Math.min(...mine.map((t) => uses.get(t.id) ?? 0))
    const again = mine.find((t) => (uses.get(t.id) ?? 0) === fewest)
    if (i > 0 && again) {
      titles[id] = again
      uses.set(again.id, fewest + 1)
    } else titles[id] = { id: 'mesa', played: own.length, people: peopleMet(own, id) }
  })
  return titles
}

// La temporada más nueva sin perder. La que se está jugando vale mientras siga así.
function unbeaten(own: TitleMatch[], id: string, now: Date): AdnTitle | null {
  const seasons = new Map<number, { played: number; lost: number }>()
  for (const m of own) {
    const year = seasonYearOf(m.played_at)
    const s = seasons.get(year) ?? { played: 0, lost: 0 }
    s.played += 1
    if (m.winner !== sideOf(m, id)) s.lost += 1
    seasons.set(year, s)
  }
  const clean = [...seasons].filter(([year, s]) => year <= seasonYearOf(now) && s.lost === 0 && s.played >= MIN_MATCHES).sort((a, b) => b[0] - a[0])
  return clean.length > 0 ? { id: 'imbatible', year: clean[0][0], played: clean[0][1].played } : null
}

// Lo mínimo para que la frase tenga sentido. gap es cuánto se despega del resto.
function earned(t: AdnTitle, gap: number): boolean {
  switch (t.id) {
    case 'remontada':
      return t.count >= 1
    case 'batacazo':
    case 'final':
    case 'paliza':
      return t.count >= 2
    case 'racha':
      return t.count >= 4
    case 'mano':
      return t.won / t.played > 0.5
    case 'yunta':
      return t.won / t.played >= 0.6
    case 'hueso':
      return t.margin <= 8 || gap > 0
    case 'infaltable':
      return t.played / t.of >= 0.5 || gap > 0
    default:
      return true
  }
}

function candidates(own: TitleMatch[], id: string, groupMatches: number): Candidate[] {
  const genes: Record<GeneId, number> = { remontada: 0, batacazo: 0, final: 0, paliza: 0, mano: 0, mesa: 0 }
  const pica = { won: 0, played: 0 }
  const lost = { count: 0, mine: 0, theirs: 0 }
  const long = { count: 0, minutes: 0 }
  const partners = new Map<string, { name: string; played: number; won: number }>()
  let most = 0
  let streak = 0
  let bestStreak = 0
  for (const m of own) {
    const side = sideOf(m, id)
    const win = m.winner === side
    const found = matchGenes(m, id)
    for (const g of found) genes[g] += 1
    if (found.includes('remontada')) {
      const worst = worstMoment(m, side)
      if (worst) most = Math.max(most, worst.theirs - worst.mine)
    }
    const result = picaPicaResult(m, id)
    if (result) pica.played += 1
    if (result === 'won') pica.won += 1
    streak = win ? streak + 1 : 0
    bestStreak = Math.max(bestStreak, streak)
    if (!win) {
      lost.count += 1
      lost.mine += side === 'A' ? m.score_a : m.score_b
      lost.theirs += side === 'A' ? m.score_b : m.score_a
    }
    const minutes = (m.duration_seconds ?? 0) / 60
    if (minutes > 0 && minutes <= LONGEST_REAL_MINUTES) {
      long.count += 1
      long.minutes += minutes
    }
    const ids = side === 'A' ? m.team_a_player_ids : m.team_b_player_ids
    const names = side === 'A' ? m.team_a_player_names : m.team_b_player_names
    ids.forEach((mate, i) => {
      if (mate === id) return
      const p = partners.get(mate) ?? { name: names[i], played: 0, won: 0 }
      // Los partidos van del más viejo al más nuevo: queda el nombre actual.
      partners.set(mate, { name: names[i], played: p.played + 1, won: p.won + (win ? 1 : 0) })
    })
  }

  const n = own.length
  const list: Candidate[] = [
    { title: { id: 'remontada', count: genes.remontada, most }, sum: genes.remontada, over: n },
    { title: { id: 'batacazo', count: genes.batacazo }, sum: genes.batacazo, over: n },
    { title: { id: 'final', count: genes.final }, sum: genes.final, over: n },
    { title: { id: 'paliza', count: genes.paliza }, sum: genes.paliza, over: n },
    { title: { id: 'racha', count: bestStreak }, sum: bestStreak, over: 1 },
    { title: { id: 'infaltable', played: n, of: groupMatches }, sum: n / groupMatches, over: 1 },
  ]
  if (pica.played >= MIN_SAMPLE) list.push({ title: { id: 'mano', ...pica }, sum: pica.won, over: pica.played })
  if (lost.count >= MIN_SAMPLE) {
    const margin = Math.round(lost.theirs / lost.count) - Math.round(lost.mine / lost.count)
    // Cuanto más cerca queda, mejor: se cuentan los puntos que llegó a hacer.
    list.push({ title: { id: 'hueso', margin }, sum: lost.count * TARGET - (lost.theirs - lost.mine), over: lost.count })
  }
  if (long.count >= MIN_SAMPLE) list.push({ title: { id: 'maraton', minutes: Math.round(long.minutes / long.count) }, sum: long.minutes, over: long.count })
  // La misma dupla que muestra el ADN: la de mejor saldo.
  const mate = [...partners.values()]
    .filter((p) => p.played >= MIN_SAMPLE && p.won * 2 > p.played)
    .sort((a, b) => b.won * 2 - b.played - (a.won * 2 - a.played) || b.played - a.played)[0]
  if (mate) list.push({ title: { id: 'yunta', partner: mate.name, won: mate.won, played: mate.played }, sum: mate.won, over: mate.played })
  return list
}

function peopleMet(own: TitleMatch[], id: string): number {
  const people = new Set(own.flatMap((m) => [...m.team_a_player_ids, ...m.team_b_player_ids]))
  people.delete(id)
  return people.size
}
