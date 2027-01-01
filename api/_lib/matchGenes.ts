// Qué tuvo de especial cada partido para un jugador. Lo usan el ADN (en el
// celular) y el reparto de títulos (en el servidor), así los dos cuentan igual.

export type GeneId = 'remontada' | 'mano' | 'final' | 'paliza' | 'batacazo' | 'mesa'

// Lo que hace falta de un partido: sirve tanto la fila de la base como el
// FinishedMatch del celular.
export interface GeneMatch {
  team_a_player_ids: string[]
  team_b_player_ids: string[]
  team_a_player_names: string[]
  team_b_player_names: string[]
  score_a: number
  score_b: number
  winner: 'A' | 'B'
  pica_pica_rounds: { duels: { aId?: string; bId?: string; aName: string; bName: string; scoreA: number; scoreB: number }[] }[]
  score_events: { team: 'A' | 'B'; delta: number; atSeconds: number }[]
  elo: { user_id: string; elo_before: number }[]
}

const COMEBACK_MIN = 7
const CLOSE_MAX = 3
const BLOWOUT_MAX = 15
const UPSET_MIN_GAP = 40

export const sideOf = (m: GeneMatch, userId: string): 'A' | 'B' => (m.team_a_player_ids.includes(userId) ? 'A' : 'B')

// El peor momento de un lado: cuándo estuvo abajo por más puntos. null si el
// punto a punto falta o no da el resultado final (partidos viejos).
export function worstMoment(
  m: Pick<GeneMatch, 'score_events' | 'score_a' | 'score_b'>,
  side: 'A' | 'B',
): { mine: number; theirs: number; atSeconds: number } | null {
  const total = { A: 0, B: 0 }
  let worst: { mine: number; theirs: number; atSeconds: number } | null = null
  const rival = side === 'A' ? 'B' : 'A'
  for (const e of m.score_events) {
    total[e.team] += e.delta
    if (total[rival] > total[side] && (!worst || total[rival] - total[side] >= worst.theirs - worst.mine)) {
      worst = { mine: total[side], theirs: total[rival], atSeconds: e.atSeconds }
    }
  }
  if (total.A !== m.score_a || total.B !== m.score_b) return null
  return worst
}

// Cuánto más Elo tenía el equipo de enfrente (en promedio) antes de jugar.
function rivalEloGap(m: GeneMatch, side: 'A' | 'B'): number | null {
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

export function matchGenes(m: GeneMatch, userId: string): GeneId[] {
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
  if (picaPicaResult(m, userId) === 'won') genes.push('mano')
  return genes.length > 0 ? genes : ['mesa']
}

export function isMyDuel(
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

// Cómo le fue en el pica-pica de un partido, sumando todos sus duelos. null si
// no jugó ninguno (entrar y cerrar 0 a 0 no cuenta).
export function picaPicaResult(m: GeneMatch, userId: string): 'won' | 'drawn' | 'lost' | null {
  const aIdx = m.team_a_player_ids.indexOf(userId)
  const bIdx = m.team_b_player_ids.indexOf(userId)
  let mine = 0
  let theirs = 0
  let playedAny = false
  for (const round of m.pica_pica_rounds) {
    for (const duel of round.duels) {
      const side = isMyDuel(duel, userId, aIdx, bIdx, m.team_a_player_names, m.team_b_player_names)
      if (!side || (duel.scoreA === 0 && duel.scoreB === 0)) continue
      playedAny = true
      mine += side === 'A' ? duel.scoreA : duel.scoreB
      theirs += side === 'A' ? duel.scoreB : duel.scoreA
    }
  }
  if (!playedAny) return null
  return mine > theirs ? 'won' : mine < theirs ? 'lost' : 'drawn'
}
