// Motor de Elo: todo lo de acá es puro (sin base de datos) para poder
// testearlo con datos armados a mano, y para que recomputeEloHistory se
// pueda correr las veces que haga falta sobre el mismo historial sin efectos
// de lado hasta que el llamador decide persistir el resultado.

export const INITIAL_ELO = 1000

// Un solo número para "todavía se está calibrando" en todo el sistema: el
// multiplicador ×1,5 de jugador nuevo, y la etiqueta "En calibración" que se
// ve en Ranking/Jugadores/Perfil, usan exactamente este umbral (partidos
// jugados en TOTAL, no un contador aparte para el pica-pica), para no tener
// dos nociones de "recién empieza" que puedan desalinearse entre sí.
export const CALIBRATION_GAMES = 5

// K del partido en equipo, por formato (cantidad de jugadores por lado): el
// doc original de la especificación solo contemplaba 2v2/3v3; el 1v1 (que la
// app sí soporta) se sumó después con K=40.
const TEAM_K_BY_SIZE: Record<number, number> = { 1: 40, 2: 32, 3: 24 }

// K del pica-pica: un solo número fijo (no hay escalones por experiencia acá,
// a diferencia de versiones anteriores de este motor).
export const PICA_K = 8

// Reglas del motor: agrupa todo lo que cambia entre temporadas (K por
// formato, K de pica-pica, si se amortigua el expected score, y los bonos de
// margen) para que una temporada completa use siempre el mismo conjunto, sin
// mezclar fórmulas a mitad de camino. Ver rulesetForYear más abajo.
export interface EloRuleset {
  teamKBySize: Record<number, number>
  picaK: number
  // Si está activo, el expected score E que entra en el delta (tanto de
  // equipo como de pica-pica) se amortigua a 0,25 + 0,5·E en vez de usarse
  // tal cual: acerca todos los resultados a "sorpresa moderada" aunque la
  // diferencia de rating sea grande.
  dampenExpected: boolean
  // +4 Elo al que ganó su duelo de pica-pica por margen de 7 puntos o más.
  picaMarginBonus: boolean
  // +10 Elo al equipo que ganó el partido dejando al perdedor en 15 puntos
  // o menos. Necesita EloMatchInput.scoreA/scoreB; sin esos datos, no se
  // aplica aunque el ruleset lo tenga activado (ver computeMatchDeltas).
  teamMarginBonus: boolean
  // Multiplicador aplicado mientras el jugador está "en calibración" (ver
  // CALIBRATION_GAMES): 1 lo desactiva del todo, sin tratar distinto a
  // quien recién arranca.
  newPlayerMultiplier: number
}

export const CURRENT_RULESET: EloRuleset = {
  teamKBySize: TEAM_K_BY_SIZE,
  picaK: PICA_K,
  dampenExpected: false,
  picaMarginBonus: false,
  teamMarginBonus: false,
  newPlayerMultiplier: 1.5,
}

// Propuesta para arrancar con la temporada 2027 (ver RULESET_CUTOFF_YEAR):
// K doblado en equipo y en pica-pica, expected score amortiguado, los dos
// bonos de margen activados, y sin el empujón extra de jugador nuevo.
export const RULESET_2027: EloRuleset = {
  teamKBySize: { 1: 80, 2: 64, 3: 48 },
  picaK: 16,
  dampenExpected: true,
  picaMarginBonus: true,
  teamMarginBonus: true,
  newPlayerMultiplier: 1,
}

// Las temporadas resetean duro cada 1° de enero (ver eloRecompute.ts), así
// que alcanza con elegir el ruleset por el año de la temporada: no hay
// forma de que una misma temporada quede con partidos de dos fórmulas
// distintas.
export const RULESET_CUTOFF_YEAR = 2027

export function rulesetForYear(year: number): EloRuleset {
  return year >= RULESET_CUTOFF_YEAR ? RULESET_2027 : CURRENT_RULESET
}

export function teamKFor(teamSize: number, ruleset: EloRuleset = CURRENT_RULESET): number {
  return ruleset.teamKBySize[teamSize] ?? ruleset.teamKBySize[3]
}

// ×ruleset.newPlayerMultiplier durante los primeros CALIBRATION_GAMES
// partidos de ese jugador (en total, cuenten o no pica-pica), ×1 de ahí en
// adelante. Se aplica a cada jugador por separado, tanto en el delta de
// equipo como en el de pica-pica.
export function individualMultiplier(gamesPlayedBefore: number, ruleset: EloRuleset = CURRENT_RULESET): number {
  return gamesPlayedBefore < CALIBRATION_GAMES ? ruleset.newPlayerMultiplier : 1
}

// El Elo se guarda como float (sin redondear) para que el error de redondeo
// no se vaya acumulando partido a partido; esto solo redondea para mostrar,
// en el borde de la API (nunca dentro del cálculo).
export function roundElo(value: number): number {
  return Math.round(value)
}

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
  // Solo hace falta cuando ruleset.teamMarginBonus está activo (ver
  // EloRuleset); partidos viejos recalculados con el ruleset actual nunca
  // lo necesitan, así que queda opcional en vez de forzar a todos los
  // llamadores a pasarlo.
  scoreA?: number
  scoreB?: number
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

export interface PlayerState {
  rating: number
  gamesPlayed: number
}

// La función pura de UN partido: recibe el partido y el estado de cada
// jugador ANTES de jugarlo (rating + partidos jugados), y devuelve para
// cada uno su fila completa (antes, delta de equipo, delta de pica-pica,
// después). No toca nada de afuera ni sabe nada de base de datos — es la
// pieza que pide el punto 1 del documento de Elo, y la que recomputeEloHistory
// encadena partido a partido para rehacer el historial completo.
function adjustExpected(e: number, ruleset: EloRuleset): number {
  return ruleset.dampenExpected ? 0.25 + 0.5 * e : e
}

export function computeMatchDeltas(
  m: EloMatchInput,
  before: Map<string, PlayerState>,
  ruleset: EloRuleset = CURRENT_RULESET,
): EloMatchPlayerRow[] {
  const stateOf = (id: string): PlayerState => before.get(id) ?? { rating: INITIAL_ELO, gamesPlayed: 0 }
  const teamSize = m.teamAPlayerIds.length
  // El pica-pica es solo para 3v3 (ver validateMatchInput): un partido viejo
  // que de alguna forma haya quedado guardado con rondas en otro formato las
  // ignora acá en vez de romper el recálculo.
  const hasPicaPica = teamSize === 3 && m.picaPicaRounds.length > 0
  const kTeam = teamKFor(teamSize, ruleset)
  const aAvg = m.teamAPlayerIds.reduce((sum, id) => sum + stateOf(id).rating, 0) / teamSize
  const bAvg = m.teamBPlayerIds.reduce((sum, id) => sum + stateOf(id).rating, 0) / teamSize
  const eA = adjustExpected(expectedScore(aAvg, bAvg), ruleset)
  const eB = adjustExpected(1 - expectedScore(aAvg, bAvg), ruleset)
  const sA = m.winner === 'A' ? 1 : 0
  const sB = 1 - sA

  const teamDelta = new Map<string, number>()
  const picaDelta = new Map<string, number>()

  for (const id of m.teamAPlayerIds) {
    teamDelta.set(id, kTeam * individualMultiplier(stateOf(id).gamesPlayed, ruleset) * (sA - eA))
    picaDelta.set(id, 0)
  }
  for (const id of m.teamBPlayerIds) {
    teamDelta.set(id, kTeam * individualMultiplier(stateOf(id).gamesPlayed, ruleset) * (sB - eB))
    picaDelta.set(id, 0)
  }

  if (ruleset.teamMarginBonus && m.scoreA !== undefined && m.scoreB !== undefined) {
    const loserScore = sA === 1 ? m.scoreB : m.scoreA
    if (loserScore <= 15) {
      const winnerIds = sA === 1 ? m.teamAPlayerIds : m.teamBPlayerIds
      for (const id of winnerIds) teamDelta.set(id, (teamDelta.get(id) ?? 0) + 10)
    }
  }

  if (hasPicaPica) {
    for (const d of aggregateMatchPicaPica(m.picaPicaRounds)) {
      // Sin id de los dos lados no hay a quién actualizarle el Elo (ver
      // PicaPicaDuelResult): le pasa a partidos de antes de que empezáramos
      // a guardar el id, y no hay forma de reconstruirlo acá.
      if (!d.aId || !d.bId) continue
      // 0 a 0 real es "no se llegó a jugar" (se entró y se cerró sin cargar
      // nada), la misma convención que ya usa el resto de la app para el
      // pica-pica: no mueve el Elo.
      if (d.scoreA === 0 && d.scoreB === 0) continue

      const ratingA = stateOf(d.aId).rating
      const ratingB = stateOf(d.bId).rating
      const eI = adjustExpected(expectedScore(ratingA, ratingB), ruleset)
      const eJ = adjustExpected(1 - expectedScore(ratingA, ratingB), ruleset)
      const sI = d.scoreA > d.scoreB ? 1 : d.scoreA < d.scoreB ? 0 : 0.5
      const sJ = 1 - sI

      let dA = ruleset.picaK * individualMultiplier(stateOf(d.aId).gamesPlayed, ruleset) * (sI - eI)
      let dB = ruleset.picaK * individualMultiplier(stateOf(d.bId).gamesPlayed, ruleset) * (sJ - eJ)

      if (ruleset.picaMarginBonus) {
        const margin = d.scoreA - d.scoreB
        if (margin >= 7) dA += 4
        else if (margin <= -7) dB += 4
      }

      picaDelta.set(d.aId, dA)
      picaDelta.set(d.bId, dB)
    }
  }

  return [...m.teamAPlayerIds, ...m.teamBPlayerIds].map((id) => {
    const eloBefore = stateOf(id).rating
    const eloTeamDelta = teamDelta.get(id) ?? 0
    const eloPicaDelta = picaDelta.get(id) ?? 0
    return { matchId: m.id, userId: id, eloBefore, eloTeamDelta, eloPicaDelta, eloAfter: eloBefore + eloTeamDelta + eloPicaDelta }
  })
}

// Recorre TODO el historial en orden cronológico (el llamador es quien
// garantiza ese orden) y recalcula el Elo de cero, encadenando
// computeMatchDeltas partido a partido: no hay forma de actualizar de forma
// incremental sin arriesgarse a que un partido que llega desordenado (la
// cola de sincronización offline puede subir un partido viejo después de uno
// más nuevo) deje todo lo posterior mal calculado en silencio.
export function recomputeEloHistory(
  matches: EloMatchInput[],
  ruleset: EloRuleset = CURRENT_RULESET,
): EloRecomputeResult {
  const state = new Map<string, PlayerState>()
  const rows: EloMatchPlayerRow[] = []

  for (const m of matches) {
    const matchRows = computeMatchDeltas(m, state, ruleset)
    for (const row of matchRows) {
      state.set(row.userId, { rating: row.eloAfter, gamesPlayed: (state.get(row.userId)?.gamesPlayed ?? 0) + 1 })
    }
    rows.push(...matchRows)
  }

  const ratings = new Map([...state].map(([id, s]) => [id, s.rating]))
  const gamesPlayed = new Map([...state].map(([id, s]) => [id, s.gamesPlayed]))
  return { ratings, gamesPlayed, rows }
}

// Las validaciones de la sección 1.5 del documento que no necesitan la base
// de datos (existencia de los jugadores sí hace falta consultarla, eso se
// chequea en api/matches.ts). Devuelve el mensaje de error, o null si está
// todo bien.
export interface ValidatableMatchInput {
  teamAPlayerIds: string[]
  teamBPlayerIds: string[]
  scoreA: number
  scoreB: number
  winner: 'A' | 'B'
  picaPicaRounds: EloRound[]
}

export function validateMatchInput(input: ValidatableMatchInput): string | null {
  const teamSize = input.teamAPlayerIds.length
  if (teamSize < 1 || teamSize > 3 || input.teamBPlayerIds.length !== teamSize) {
    return 'Los equipos tienen que tener 1, 2 o 3 jugadores cada uno, y el mismo tamaño los dos'
  }

  const allIds = [...input.teamAPlayerIds, ...input.teamBPlayerIds]
  if (new Set(allIds).size !== allIds.length) {
    return 'Hay un jugador repetido en el partido'
  }

  if (input.scoreA < 0 || input.scoreB < 0) {
    return 'El puntaje no puede ser negativo'
  }

  if (input.winner !== 'A' && input.winner !== 'B') {
    return 'Falta el equipo ganador'
  }

  if (input.picaPicaRounds.length > 0) {
    if (teamSize !== 3) {
      return 'El pica-pica solo existe en partidos 3 contra 3'
    }
    let fixedPairing: (readonly [string | undefined, string | undefined])[] | null = null
    for (const round of input.picaPicaRounds) {
      if (round.duels.length !== teamSize) {
        return 'Cada ronda de pica-pica tiene que tener un duelo por pareja'
      }
      const pairing = round.duels.map((d) => [d.aId, d.bId] as const)
      if (!fixedPairing) {
        fixedPairing = pairing
      } else if (pairing.some(([a, b], i) => a !== fixedPairing![i][0] || b !== fixedPairing![i][1])) {
        return 'Las parejas de pica-pica no pueden cambiar dentro del mismo partido'
      }
      for (const d of round.duels) {
        if (d.aId !== undefined && !input.teamAPlayerIds.includes(d.aId)) {
          return 'Un duelo de pica-pica tiene que enfrentar a un jugador de cada equipo'
        }
        if (d.bId !== undefined && !input.teamBPlayerIds.includes(d.bId)) {
          return 'Un duelo de pica-pica tiene que enfrentar a un jugador de cada equipo'
        }
        if (d.scoreA < 0 || d.scoreB < 0) {
          return 'El puntaje del pica-pica no puede ser negativo'
        }
      }
    }
  }

  return null
}
