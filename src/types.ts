import type { TournamentBoard } from '../api/_lib/tournament'
import type { Tier } from '../api/_lib/tier'

export interface User {
  id: string
  name: string
  created_at?: string
  is_admin?: boolean
  // Por encima de los admins de cada grupo: puede ver todos los grupos que
  // existen y borrar uno entero (ver SuperAdminScreen). Se marca a mano
  // directo en la base, no hay pantalla para otorgarlo.
  is_super_admin?: boolean
  // Tier relativo a todo el grupo (ver api/_lib/tier.ts), persistido en
  // users.tier y recalculado en cada partido: null si el jugador todavía
  // está "en calibración" (menos de CALIBRATION_GAMES partidos jugados) y no
  // ocupa lugar en ningún tier. Opcional solo porque no todos los endpoints
  // lo completan.
  tier?: Tier | null
  // El tier de antes del último recálculo, para poder mostrar si subió o
  // bajó (ver TierTag en PlayerStats.tsx).
  previousTier?: Tier | null
  // Menos de CALIBRATION_GAMES partidos generales jugados.
  calibrating?: boolean
}

export interface Group {
  id: string
  name: string
  emoji: string | null
  color: string | null
}

export interface GroupMembership {
  group: Group
  user: User
}

export interface Pairing {
  teamAPlayerId: string
  teamAPlayerName: string
  teamBPlayerId: string
  teamBPlayerName: string
}

export interface PicaPicaDuel {
  scoreA: number
  scoreB: number
}

export interface PicaPicaDuelResult {
  // Los partidos guardados antes de que empezáramos a persistir esto no
  // tienen aId/bId (solo el nombre de ese momento): el récord agregado de
  // pica-pica cae al nombre para esos casos viejos.
  aId?: string
  bId?: string
  aName: string
  bName: string
  scoreA: number
  scoreB: number
}

export interface PicaPicaRoundResult {
  duels: PicaPicaDuelResult[]
}

// 'confirming': alguno de los dos equipos llegó a TARGET_SCORE pero todavía
// no se confirmó el cierre (ver confirmFinish/backToScoreboard en
// useAppState.ts) — a propósito distinto de 'finished', que es el único
// momento en que el partido se manda a sincronizar.
export type MatchStatus = 'playing' | 'confirming' | 'finished'

export interface ScoreEvent {
  team: 'A' | 'B'
  // Segundos desde que arrancó el partido, no una fecha absoluta: así no
  // depende del reloj del dispositivo y queda consistente con duration_seconds.
  atSeconds: number
  // Casi siempre 1 (un "+1" tocado a mano), salvo la diferencia que suma de
  // una sola vez el pica-pica al cerrar la ronda.
  delta: number
  // Marca el evento que sumó un cierre de pica-pica (en vez de un "+1" a
  // mano): hace falta para poder deshacer justo ESE evento si se corrige la
  // última ronda, sin confundirlo con un punto manual que casualmente tenga
  // el mismo delta.
  picaPica?: true
}

export interface ActiveMatch {
  id: string
  teamAName: string
  teamBName: string
  teamAPlayerIds: string[]
  teamBPlayerIds: string[]
  teamAPlayerNames: string[]
  teamBPlayerNames: string[]
  pairings: Pairing[]
  scoreA: number
  scoreB: number
  manoTeam: 'A' | 'B'
  status: MatchStatus
  inPicaPica: boolean
  picaPicaDuels: PicaPicaDuel[]
  picaPicaTotalA: number
  picaPicaTotalB: number
  picaPicaRounds: number
  picaPicaRoundsHistory: PicaPicaRoundResult[]
  scoreEvents: ScoreEvent[]
  startedAt: string
  finishedAt?: string
  // Presente solo si este partido es un cruce de un torneo.
  tournamentContext?: TournamentContext
  // Quién estaba logueado en este dispositivo cuando se creó el partido (no
  // necesariamente uno de los jugadores). Solo para auditoría en el panel de
  // administrador — ver api/_lib/ensureSchema.ts.
  recordedByUserId?: string
  // Presente cuando el servidor ya confirmó que guardó este partido
  // terminado, con el Elo que devolvió: así, si la app se cierra y se abre en
  // el resumen, no hace falta volver a mandarlo.
  saved?: { elo: MatchEloRow[] | null }
}

// Un comentario del chat de un partido EN VIVO (ver match_messages en
// api/_lib/ensureSchema.ts). match_id es el id de live_matches, no el de
// `matches` (que recién existe cuando el partido ya terminó).
export interface MatchMessage {
  id: string
  match_id: string
  user_id: string
  user_name: string
  content: string
  created_at: string
}

// El antes/después de Elo de un jugador en un partido puntual (ver
// api/_lib/elo.ts). user_id en vez de userId porque viaja tal cual sale de
// match_elo, sin remapear a camelCase en el servidor.
export interface MatchEloRow {
  user_id: string
  elo_before: number
  elo_team_delta: number
  elo_pica_delta: number
  elo_after: number
}

export interface FinishedMatch {
  id: string
  played_at: string
  team_a_name: string
  team_b_name: string
  team_a_player_ids: string[]
  team_b_player_ids: string[]
  team_a_player_names: string[]
  team_b_player_names: string[]
  score_a: number
  score_b: number
  winner: 'A' | 'B'
  pica_pica_played: boolean
  pica_pica_total_a: number
  pica_pica_total_b: number
  pica_pica_rounds: PicaPicaRoundResult[]
  // Los partidos guardados antes de este campo no lo tienen.
  duration_seconds: number | null
  // Lista vacía en los partidos guardados antes de este campo (no hay forma
  // de reconstruirla después del hecho).
  score_events: ScoreEvent[]
  // Lista vacía en los partidos guardados antes de que existiera el Elo (no
  // se completa retroactivamente sola: hace falta un recálculo).
  elo: MatchEloRow[]
}

// A qué cruce de qué torneo pertenece un partido (si pertenece a alguno):
// roundIndex es null para todos-contra-todos (lista plana de cruces, sin
// rondas), y el número de ronda para eliminación directa.
export interface TournamentContext {
  tournamentId: string
  roundIndex: number | null
  fixtureIndex: number
  // Índice (en tournament.teams) de cada lado de este cruce, para poder
  // calcular qué índice de equipo ganó una vez que termina el partido.
  teamAIndex: number
  teamBIndex: number
}

export interface TournamentTeam {
  name: string
  playerIds: string[]
  playerNames: string[]
}

export type TournamentFormat = 'eliminacion' | 'todos_contra_todos'
export type TournamentStatus = 'en_curso' | 'finalizado'

export interface Tournament {
  id: string
  name: string
  format: TournamentFormat
  teams: TournamentTeam[]
  board: TournamentBoard
  status: TournamentStatus
  champion_team_index: number | null
  created_by: string
  created_at: string
  finished_at: string | null
}

export interface AppState {
  activeMatch: ActiveMatch | null
}

export const TARGET_SCORE = 30
