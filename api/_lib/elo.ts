// Motor de Elo: todo lo de acá es puro (sin base de datos) para poder
// testearlo con datos armados a mano, y para que recomputeEloHistory se
// pueda correr las veces que haga falta sobre el mismo historial sin efectos
// de lado hasta que el llamador decide persistir el resultado.

export const INITIAL_ELO = 1000

// Un solo número para "todavía se está calibrando" en todo el sistema:
// el K más alto del partido en equipo, el K más alto del pica-pica, y la
// etiqueta "En calibración" que se ve en Ranking/Jugadores/Perfil usan
// exactamente este umbral, para no tener dos nociones de "recién empieza"
// que puedan desalinearse entre sí.
export const CALIBRATION_GAMES = 5

export type EloTier = 1 | 2 | 3 | 4 | 5

// Tiers centrados en 1000 (a diferencia del viejo sistema por % de
// victorias de los últimos 10 partidos): acá el tier es directamente una
// lectura del Elo actual, no una ventana de partidos recientes.
export function eloTierFromRating(rating: number): EloTier {
  if (rating < 920) return 5
  if (rating < 980) return 4
  if (rating < 1030) return 3
  if (rating < 1100) return 2
  return 1
}

// Fórmula estándar de Elo: qué fracción de "puntos" se espera que saque
// "self" contra "opponent" según la diferencia de rating entre los dos.
export function expectedScore(ratingSelf: number, ratingOpponent: number): number {
  return 1 / (1 + 10 ** ((ratingOpponent - ratingSelf) / 400))
}

// Factor K del partido general: más alto mientras el jugador todavía está
// calibrando (pocos partidos jugados), y un empujón extra si ese partido no
// tuvo pica-pica, para compensar que ahí no hay otro duelo individual que
// también mueva su Elo.
export function teamKFactor(gamesPlayedBefore: number, hasPicaPica: boolean): number {
  const base = gamesPlayedBefore < CALIBRATION_GAMES ? 32 : gamesPlayedBefore < 30 ? 24 : 16
  return hasPicaPica ? base : base + 4
}

// Factor K del pica-pica: un solo umbral, en partidos con pica-pica jugados
// (no en rondas/duelos sueltos, para ser consistente con que el pica-pica
// se calcula una vez por partido, no una vez por ronda).
export function picaKFactor(crucesPlayedBefore: number): number {
  return crucesPlayedBefore < CALIBRATION_GAMES ? 16 : 12
}

const PICA_MARGIN_FACTOR = 0.05
const PICA_MARGIN_MULTIPLIER_MAX = 2

// v2: un pica-pica ganado (o perdido) por mucha diferencia de puntos mueve
// más el Elo que uno apretado, no solo el resultado (ganó/perdió/empató). Un
// margen de 0 (empate) da 1 — ningún cambio respecto al cálculo anterior —,
// y cada punto de diferencia suma un 5% más, hasta un tope de 2x (a partir de
// 20 puntos de diferencia) para que un resultado extremo puntual no dispare
// el Elo de nadie de forma desproporcionada.
export function picaMarginMultiplier(margin: number): number {
  return Math.min(PICA_MARGIN_MULTIPLIER_MAX, 1 + PICA_MARGIN_FACTOR * Math.abs(margin))
}

// Mismo shape que PicaPicaDuelResult/PicaPicaRoundResult de src/types.ts,
// repetido acá porque api/_lib no importa de src/ (ver el mismo patrón ya
// usado en api/admin/users/[id].ts para fusionar usuarios).
export interface EloDuel {
  aId?: string
  bId?: string
  aName: string
  bName: string
  scoreA: number
  scoreB: number
}

export interface EloRound {
  duels: EloDuel[]
}

export interface EloMatchInput {
  id: string
  teamAPlayerIds: string[]
  teamBPlayerIds: string[]
  winner: 'A' | 'B'
  picaPicaRounds: EloRound[]
}

export interface EloMatchPlayerRow {
  matchId: string
  userId: string
  eloBefore: number
  eloTeamDelta: number
  eloPicaDelta: number
  eloAfter: number
}

export interface EloRecomputeResult {
  ratings: Map<string, number>
  gamesPlayed: Map<string, number>
  picaCruces: Map<string, number>
  rows: EloMatchPlayerRow[]
}

// Las parejas de pica-pica no cambian dentro de un mismo partido (mismo
// motivo que aggregatePicaPicaRounds de src/lib/picaPica.ts, reimplementado
// acá en vez de importado): si se jugó más de una ronda, el neto de esa
// pareja en TODO el partido es lo que cuenta para el Elo, no cada ronda
// suelta.
export function aggregateMatchPicaPica(rounds: EloRound[]): EloDuel[] {
  const totals: EloDuel[] = []
  for (const round of rounds) {
    round.duels.forEach((d, i) => {
      const existing = totals[i]
      if (existing) {
        existing.scoreA += d.scoreA
        existing.scoreB += d.scoreB
      } else {
        totals[i] = { ...d }
      }
    })
  }
  return totals
}

// Recorre TODO el historial en orden cronológico (el llamador es quien
// garantiza ese orden) y recalcula el Elo de cero: no hay forma de
// actualizar de forma incremental sin arriesgarse a que un partido que
// llega desordenado (la cola de sincronización offline puede subir un
// partido viejo después de uno más nuevo) deje todo lo posterior mal
// calculado en silencio.
export function recomputeEloHistory(matches: EloMatchInput[]): EloRecomputeResult {
  const ratings = new Map<string, number>()
  const gamesPlayed = new Map<string, number>()
  const picaCruces = new Map<string, number>()
  const rows: EloMatchPlayerRow[] = []

  const ratingOf = (id: string) => ratings.get(id) ?? INITIAL_ELO
  const gamesOf = (id: string) => gamesPlayed.get(id) ?? 0
  const crucesOf = (id: string) => picaCruces.get(id) ?? 0

  for (const m of matches) {
    const hasPicaPica = m.picaPicaRounds.length > 0
    const aAvg = m.teamAPlayerIds.reduce((sum, id) => sum + ratingOf(id), 0) / m.teamAPlayerIds.length
    const bAvg = m.teamBPlayerIds.reduce((sum, id) => sum + ratingOf(id), 0) / m.teamBPlayerIds.length
    const eA = expectedScore(aAvg, bAvg)
    const eB = 1 - eA
    const sA = m.winner === 'A' ? 1 : 0
    const sB = 1 - sA

    const before = new Map<string, number>()
    const teamDelta = new Map<string, number>()
    const picaDelta = new Map<string, number>()

    for (const id of m.teamAPlayerIds) {
      before.set(id, ratingOf(id))
      teamDelta.set(id, Math.round(teamKFactor(gamesOf(id), hasPicaPica) * (sA - eA)))
      picaDelta.set(id, 0)
    }
    for (const id of m.teamBPlayerIds) {
      before.set(id, ratingOf(id))
      teamDelta.set(id, Math.round(teamKFactor(gamesOf(id), hasPicaPica) * (sB - eB)))
      picaDelta.set(id, 0)
    }

    if (hasPicaPica) {
      for (const d of aggregateMatchPicaPica(m.picaPicaRounds)) {
        // Sin id de los dos lados no hay a quién actualizarle el Elo (ver
        // PicaPicaDuelResult): le pasa a partidos de antes de que
        // empezáramos a guardar el id, y no hay forma de reconstruirlo acá.
        if (!d.aId || !d.bId) continue
        // 0 a 0 real es "no se llegó a jugar" (se entró y se cerró sin
        // cargar nada), la misma convención que ya usa el resto de la app
        // para el pica-pica: no mueve el Elo ni cuenta como un cruce más.
        if (d.scoreA === 0 && d.scoreB === 0) continue

        const ratingA = ratingOf(d.aId)
        const ratingB = ratingOf(d.bId)
        const ePica = expectedScore(ratingA, ratingB)
        const sPica = d.scoreA > d.scoreB ? 1 : d.scoreA < d.scoreB ? 0 : 0.5
        const margin = picaMarginMultiplier(d.scoreA - d.scoreB)

        picaDelta.set(d.aId, Math.round(picaKFactor(crucesOf(d.aId)) * (sPica - ePica) * margin))
        picaDelta.set(d.bId, Math.round(picaKFactor(crucesOf(d.bId)) * (1 - sPica - (1 - ePica)) * margin))

        picaCruces.set(d.aId, crucesOf(d.aId) + 1)
        picaCruces.set(d.bId, crucesOf(d.bId) + 1)
      }
    }

    for (const id of [...m.teamAPlayerIds, ...m.teamBPlayerIds]) {
      const eloBefore = before.get(id)!
      const eloTeamDelta = teamDelta.get(id) ?? 0
      const eloPicaDelta = picaDelta.get(id) ?? 0
      const eloAfter = eloBefore + eloTeamDelta + eloPicaDelta
      ratings.set(id, eloAfter)
      gamesPlayed.set(id, gamesOf(id) + 1)
      rows.push({ matchId: m.id, userId: id, eloBefore, eloTeamDelta, eloPicaDelta, eloAfter })
    }
  }

  return { ratings, gamesPlayed, picaCruces, rows }
}
