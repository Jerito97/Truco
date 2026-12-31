import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getPool } from './_lib/db.js'
import { ensureSchema } from './_lib/ensureSchema.js'
import { recomputeElo } from './_lib/eloRecompute.js'
import { roundElo, validateMatchInput, type EloDuel, type EloRound } from './_lib/elo.js'
import { getUserGroupId } from './_lib/requireAdmin.js'
import { seasonYearOf } from './_lib/seasonYear.js'
import { UUID_RE } from './_lib/validation.js'
import { toWidgetMatch, WIDGET_KEY_RE, WIDGET_MATCH_LIMIT, type WidgetMatchRow } from './_lib/widget.js'
import { isValidMatchId, isValidMatchMessageContent, MATCH_MESSAGE_MAX_LENGTH } from './_lib/matchChat.js'

// El Elo se guarda sin redondear (ver roundElo en api/_lib/elo.ts); esto
// redondea recién acá, justo antes de mandarlo al frontend, para no romper
// el "+21"/"1000 → 1021" que ya espera mostrar como enteros.
function roundEloRow<T extends { elo_before: number; elo_team_delta: number; elo_pica_delta: number; elo_after: number }>(
  row: T,
): T {
  return {
    ...row,
    elo_before: roundElo(row.elo_before),
    elo_team_delta: roundElo(row.elo_team_delta),
    elo_pica_delta: roundElo(row.elo_pica_delta),
    elo_after: roundElo(row.elo_after),
  }
}

function isValidDuel(d: unknown): d is EloDuel {
  if (typeof d !== 'object' || d === null) return false
  const duel = d as Record<string, unknown>
  return (
    (duel.aId === undefined || typeof duel.aId === 'string') &&
    (duel.bId === undefined || typeof duel.bId === 'string') &&
    typeof duel.scoreA === 'number' &&
    typeof duel.scoreB === 'number'
  )
}

// Forma mínima de una ronda de pica-pica tal como la manda el cliente: aId/bId
// son opcionales (partidos viejos sin id guardado), pero si vienen tienen que
// ser string, y los puntajes tienen que ser números. Las reglas de negocio
// (solo en 3v3, un duelo por cada jugador de cada equipo, parejas fijas)
// las chequea validateMatchInput, no esto.
function isValidPicaPicaRounds(rounds: unknown): rounds is EloRound[] {
  if (!Array.isArray(rounds)) return false
  return rounds.every(
    (round) =>
      typeof round === 'object' &&
      round !== null &&
      Array.isArray((round as { duels?: unknown }).duels) &&
      (round as { duels: unknown[] }).duels.every(isValidDuel),
  )
}

// Los mano a mano de un partido en vivo, para mostrar. Si algo no tiene la
// forma esperada se guarda vacío en vez de rechazar el marcador entero.
function liveDuels(duels: unknown) {
  if (!Array.isArray(duels) || duels.length > 3) return []
  const valid = duels.every(
    (d) =>
      isValidDuel(d) &&
      typeof (d as { aName?: unknown }).aName === 'string' &&
      typeof (d as { bName?: unknown }).bName === 'string',
  )
  if (!valid) return []
  return duels.map(({ aName, bName, scoreA, scoreB }) => ({ aName, bName, scoreA, scoreB }))
}

import {
  applyEliminationResult,
  applyRoundRobinResult,
  buildBracket,
  buildRoundRobin,
  getEliminationChampion,
  getRoundRobinChampion,
  isEliminationComplete,
  isRoundRobinComplete,
  shuffle,
  type Bracket,
  type RoundRobinBoard,
} from './_lib/tournament.js'

const MAX_TOURNAMENT_TEAMS = 8

// Tope de la lista de partidos. El Perfil, las Estadísticas y los cara a cara
// se cuentan en la app a partir de esta lista, así que tiene que alcanzar para
// TODO el historial: con un tope bajo los números se clavan ahí. Está solo
// para que la respuesta no pase el máximo que deja mandar Vercel (4,5 MB).
const MATCH_LIST_LIMIT = 700

// Un partido jugado sin señal se puede subir días después. Más viejo que
// esto es más probable que sea un dato roto que un partido de verdad.
const MAX_FINISHED_SECONDS_AGO = 60 * 24 * 3600

// Los torneos comparten este archivo con los partidos (en vez de un
// api/tournaments.ts aparte) para no sumar una función serverless más: el
// plan Hobby de Vercel tiene un tope de 12, y ya estábamos justo en el
// límite antes de agregar esto — ver api/_lib/tournament.ts.
async function handleCreateTournament(req: VercelRequest, res: VercelResponse) {
  const pool = getPool()
  const b = req.body ?? {}
  const { name, format, teams, createdBy } = b

  const teamsValid =
    Array.isArray(teams) &&
    teams.length >= 2 &&
    teams.length <= MAX_TOURNAMENT_TEAMS &&
    teams.every(
      (t: unknown) =>
        typeof t === 'object' &&
        t !== null &&
        typeof (t as { name?: unknown }).name === 'string' &&
        ((t as { name: string }).name as string).trim().length > 0 &&
        Array.isArray((t as { playerIds?: unknown }).playerIds) &&
        ((t as { playerIds: unknown[] }).playerIds as unknown[]).length >= 1 &&
        ((t as { playerIds: unknown[] }).playerIds as unknown[]).length <= 3 &&
        ((t as { playerIds: unknown[] }).playerIds as unknown[]).every(
          (id) => typeof id === 'string' && UUID_RE.test(id),
        ) &&
        Array.isArray((t as { playerNames?: unknown }).playerNames) &&
        ((t as { playerNames: unknown[] }).playerNames as unknown[]).length ===
          ((t as { playerIds: unknown[] }).playerIds as unknown[]).length &&
        ((t as { playerNames: unknown[] }).playerNames as unknown[]).every((n) => typeof n === 'string'),
    )

  const valid =
    typeof name === 'string' &&
    name.trim().length > 0 &&
    (format === 'eliminacion' || format === 'todos_contra_todos') &&
    teamsValid &&
    typeof createdBy === 'string' &&
    UUID_RE.test(createdBy)

  if (!valid) {
    res.status(400).json({ error: 'Datos de torneo inválidos' })
    return
  }

  // Resuelve a qué grupo pertenece el torneo (el de quien lo crea) y
  // confirma que TODOS los jugadores de TODOS los equipos sean de ese mismo
  // grupo — nunca se confía en un group_id que mande el cliente.
  const groupId = await getUserGroupId(pool, createdBy)
  if (!groupId) {
    res.status(400).json({ error: 'Usuario desconocido' })
    return
  }
  const allPlayerIds: string[] = teams.flatMap((t: { playerIds: string[] }) => t.playerIds)
  const playerGroups = await pool.query<{ group_id: string }>(
    'select distinct group_id from users where id = any($1::uuid[])',
    [allPlayerIds],
  )
  if (playerGroups.rows.length !== 1 || playerGroups.rows[0].group_id !== groupId) {
    res.status(400).json({ error: 'Hay jugadores de otro grupo en este torneo' })
    return
  }

  // El sorteo de la eliminación directa tiene que ser al azar (quién juega
  // contra quién, y a quién le toca bye), no en el orden en que se cargaron
  // los equipos: se baraja antes de armar el bracket y se guarda ya
  // barajado, para que los índices del bracket y de `teams` coincidan.
  const orderedTeams = format === 'eliminacion' ? shuffle(teams) : teams
  const board = format === 'eliminacion' ? buildBracket(orderedTeams.length) : buildRoundRobin(orderedTeams.length)

  const result = await pool.query(
    `insert into tournaments (name, format, teams, board, created_by, group_id)
     values ($1, $2, $3::jsonb, $4::jsonb, $5, $6)
     returning *`,
    [name.trim(), format, JSON.stringify(orderedTeams), JSON.stringify(board), createdBy, groupId],
  )
  res.status(201).json(result.rows[0])
}

async function handleGetTournament(res: VercelResponse, id: string, groupId: string) {
  const pool = getPool()
  if (!UUID_RE.test(id)) {
    res.status(400).json({ error: 'Id inválido' })
    return
  }
  const result = await pool.query('select * from tournaments where id = $1 and group_id = $2', [id, groupId])
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'No encontrado' })
    return
  }
  res.status(200).json(result.rows[0])
}

async function handleListTournaments(req: VercelRequest, res: VercelResponse, groupId: string) {
  const pool = getPool()
  const status = req.query.status === 'en_curso' || req.query.status === 'finalizado' ? req.query.status : null
  const result = status
    ? await pool.query(
        'select * from tournaments where group_id = $1 and status = $2 order by created_at desc limit 20',
        [groupId, status],
      )
    : await pool.query('select * from tournaments where group_id = $1 order by created_at desc limit 20', [groupId])
  res.status(200).json(result.rows)
}

// Comentarios de un partido EN VIVO (match_id es el id de live_matches, no
// el de `matches`): cualquiera del grupo puede escribir, esté jugando o
// mirando desde "en vivo ahora" en Inicio — no solo los que juegan.
async function handleSendMatchMessage(req: VercelRequest, res: VercelResponse) {
  const pool = getPool()
  const b = req.body ?? {}
  const { matchId, userId, content } = b

  const valid =
    isValidMatchId(matchId) && typeof userId === 'string' && UUID_RE.test(userId) && isValidMatchMessageContent(content)
  if (!valid) {
    res.status(400).json({ error: `Mensaje inválido (hasta ${MATCH_MESSAGE_MAX_LENGTH} caracteres)` })
    return
  }

  const groupId = await getUserGroupId(pool, userId)
  if (!groupId) {
    res.status(400).json({ error: 'Usuario desconocido' })
    return
  }

  // El partido tiene que seguir en vivo y ser del mismo grupo de quien
  // escribe: nunca se confía en el matchId solo (alguien podría probar con
  // cualquier id de otro grupo).
  const liveCheck = await pool.query('select 1 from live_matches where id = $1 and group_id = $2', [matchId, groupId])
  if (liveCheck.rows.length === 0) {
    res.status(404).json({ error: 'Ese partido ya no está en vivo' })
    return
  }

  const userRow = await pool.query('select name from users where id = $1', [userId])
  if (userRow.rows.length === 0) {
    res.status(400).json({ error: 'Usuario desconocido' })
    return
  }

  const result = await pool.query(
    `insert into match_messages (match_id, group_id, user_id, user_name, content)
     values ($1,$2,$3,$4,$5)
     returning id, match_id, user_id, user_name, content, created_at`,
    [matchId, groupId, userId, userRow.rows[0].name, content.trim()],
  )
  res.status(201).json(result.rows[0])
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  await ensureSchema()
  const pool = getPool()

  if (req.method === 'POST' && req.body?.resource === 'tournament') {
    await handleCreateTournament(req, res)
    return
  }

  if (req.method === 'POST' && req.body?.resource === 'match_message') {
    await handleSendMatchMessage(req, res)
    return
  }

  if (req.method === 'GET' && typeof req.query.tournamentId === 'string') {
    const groupId = await getUserGroupId(pool, req.query.userId)
    if (!groupId) {
      res.status(400).json({ error: 'Falta userId' })
      return
    }
    await handleGetTournament(res, req.query.tournamentId, groupId)
    return
  }

  if (req.method === 'GET' && req.query.tournaments === '1') {
    const groupId = await getUserGroupId(pool, req.query.userId)
    if (!groupId) {
      res.status(400).json({ error: 'Falta userId' })
      return
    }
    await handleListTournaments(req, res, groupId)
    return
  }

  if (req.method === 'POST') {
    const b = req.body ?? {}
    const {
      clientId,
      teamAName,
      teamBName,
      teamAPlayerIds,
      teamBPlayerIds,
      teamAPlayerNames,
      teamBPlayerNames,
      scoreA,
      scoreB,
      winner,
      picaPicaPlayed,
      picaPicaTotalA,
      picaPicaTotalB,
      picaPicaRounds,
      durationSeconds,
      finishedSecondsAgo,
      scoreEvents,
      tournamentId,
      tournamentRound,
      tournamentIndex,
      tournamentWinnerIndex,
      recordedByUserId,
    } = b

    // Los 4 campos de torneo van siempre juntos (o ninguno): este partido es
    // un cruce de un torneo, o no lo es.
    const hasTournamentContext = tournamentId !== undefined
    const tournamentContextValid =
      !hasTournamentContext ||
      (typeof tournamentId === 'string' &&
        UUID_RE.test(tournamentId) &&
        (tournamentRound === null || typeof tournamentRound === 'number') &&
        typeof tournamentIndex === 'number' &&
        typeof tournamentWinnerIndex === 'number')

    const teamSize = Array.isArray(teamAPlayerIds) ? teamAPlayerIds.length : 0
    const picaPicaRoundsValid = picaPicaRounds === undefined || isValidPicaPicaRounds(picaPicaRounds)
    const normalizedPicaPicaRounds: EloRound[] = picaPicaRoundsValid && Array.isArray(picaPicaRounds) ? picaPicaRounds : []

    const valid =
      typeof teamAName === 'string' &&
      typeof teamBName === 'string' &&
      teamSize >= 1 &&
      teamSize <= 3 &&
      Array.isArray(teamAPlayerIds) &&
      teamAPlayerIds.every((id: unknown) => typeof id === 'string' && UUID_RE.test(id)) &&
      Array.isArray(teamBPlayerIds) &&
      teamBPlayerIds.length === teamSize &&
      teamBPlayerIds.every((id: unknown) => typeof id === 'string' && UUID_RE.test(id)) &&
      Array.isArray(teamAPlayerNames) &&
      teamAPlayerNames.length === teamSize &&
      teamAPlayerNames.every((n: unknown) => typeof n === 'string') &&
      Array.isArray(teamBPlayerNames) &&
      teamBPlayerNames.length === teamSize &&
      teamBPlayerNames.every((n: unknown) => typeof n === 'string') &&
      typeof scoreA === 'number' &&
      typeof scoreB === 'number' &&
      (winner === 'A' || winner === 'B') &&
      (clientId === undefined || (typeof clientId === 'string' && clientId.length > 0 && clientId.length <= 100)) &&
      (durationSeconds === undefined || (typeof durationSeconds === 'number' && durationSeconds >= 0)) &&
      (recordedByUserId === undefined || recordedByUserId === null || (typeof recordedByUserId === 'string' && UUID_RE.test(recordedByUserId))) &&
      picaPicaRoundsValid &&
      tournamentContextValid

    if (!valid) {
      res.status(400).json({ error: 'Datos de partido inválidos' })
      return
    }

    // Reglas de negocio del motor de Elo (tamaño de equipo, jugadores
    // repetidos, puntaje negativo, pica-pica solo en 3v3 y bien armado): ver
    // api/_lib/elo.ts. La existencia de los jugadores (no "desconocidos") es
    // lo único que no chequea esa función pura, porque necesita la base.
    const eloValidationError = validateMatchInput({
      teamAPlayerIds,
      teamBPlayerIds,
      scoreA,
      scoreB,
      winner,
      picaPicaRounds: normalizedPicaPicaRounds,
    })
    if (eloValidationError) {
      res.status(400).json({ error: eloValidationError })
      return
    }

    // Además de confirmar que todos existen, esto resuelve a qué grupo
    // pertenece el partido: todos los jugadores tienen que ser del MISMO
    // grupo (cada jugador vive en uno solo), nunca se confía en un group_id
    // que mande el cliente.
    const allPlayerIds: string[] = [...teamAPlayerIds, ...teamBPlayerIds]
    const playerGroups = await pool.query<{ group_id: string; count: string }>(
      'select group_id, count(*) from users where id = any($1::uuid[]) group by group_id',
      [allPlayerIds],
    )
    const totalKnown = playerGroups.rows.reduce((sum, r) => sum + Number(r.count), 0)
    if (totalKnown !== allPlayerIds.length) {
      res.status(400).json({ error: 'Hay un jugador desconocido en el partido' })
      return
    }
    if (playerGroups.rows.length !== 1) {
      res.status(400).json({ error: 'Los jugadores de este partido son de grupos distintos' })
      return
    }
    const groupId = playerGroups.rows[0].group_id

    // La fecha del partido es cuándo se terminó, no cuándo llegó acá (si se
    // jugó sin señal puede pasar mucho en el medio). Viene como "hace cuántos
    // segundos" y no como fecha para no depender de que el celular tenga bien
    // la hora. Las versiones viejas de la app no lo mandan: queda en ahora.
    const secondsAgo =
      typeof finishedSecondsAgo === 'number' && finishedSecondsAgo >= 0 && finishedSecondsAgo <= MAX_FINISHED_SECONDS_AGO
        ? finishedSecondsAgo
        : 0

    const result = await pool.query(
      `insert into matches (
        client_id,
        team_a_name, team_b_name,
        team_a_player_ids, team_b_player_ids,
        team_a_player_names, team_b_player_names,
        score_a, score_b, winner,
        pica_pica_played, pica_pica_total_a, pica_pica_total_b, pica_pica_rounds,
        duration_seconds, score_events, recorded_by_user_id, group_id, played_at
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16::jsonb,$17,$18,now() - make_interval(secs => $19))
      on conflict (client_id) where client_id is not null
        do update set client_id = excluded.client_id
      returning id, played_at`,
      [
        clientId || null,
        teamAName,
        teamBName,
        teamAPlayerIds,
        teamBPlayerIds,
        teamAPlayerNames,
        teamBPlayerNames,
        scoreA,
        scoreB,
        winner,
        !!picaPicaPlayed,
        picaPicaTotalA || 0,
        picaPicaTotalB || 0,
        JSON.stringify(normalizedPicaPicaRounds),
        typeof durationSeconds === 'number' ? durationSeconds : null,
        JSON.stringify(Array.isArray(scoreEvents) ? scoreEvents : []),
        recordedByUserId || null,
        groupId,
        secondsAgo,
      ],
    )

    // Si este partido era un cruce de un torneo, hacemos avanzar su bracket
    // (o su tabla de todos-contra-todos) con el resultado. No corre dentro
    // de una transacción con el insert de arriba: en el peor caso (se cae
    // justo acá en el medio) el partido queda guardado pero el torneo no
    // avanza solo, y hay que tocar "Jugar" de nuevo para ese cruce.
    if (hasTournamentContext) {
      const tRes = await pool.query('select * from tournaments where id = $1', [tournamentId])
      const trow = tRes.rows[0]
      if (trow && trow.status === 'en_curso') {
        const matchId = result.rows[0].id
        let board
        let complete: boolean
        let champion: number | null
        if (trow.format === 'eliminacion') {
          board = applyEliminationResult(trow.board as Bracket, tournamentRound, tournamentIndex, matchId, tournamentWinnerIndex)
          complete = isEliminationComplete(board)
          champion = complete ? getEliminationChampion(board) : null
        } else {
          board = applyRoundRobinResult(trow.board as RoundRobinBoard, tournamentIndex, matchId, tournamentWinnerIndex)
          complete = isRoundRobinComplete(board)
          // Puede dar null igual estando completo (empate en el primer puesto).
          champion = complete ? getRoundRobinChampion(board, (trow.teams as unknown[]).length) : null
        }
        await pool.query(
          `update tournaments
           set board = $1::jsonb, status = $2, champion_team_index = $3, finished_at = $4
           where id = $5`,
          [JSON.stringify(board), complete ? 'finalizado' : 'en_curso', champion, complete ? new Date().toISOString() : null, tournamentId],
        )
      }
    }

    // El Elo de toda la temporada del partido (casi siempre la actual, salvo
    // que se haya jugado en diciembre y subido en enero) se recalcula de nuevo (no hay forma
    // de actualizarlo de forma incremental: ver api/_lib/eloRecompute.ts). Si
    // esto falla no hacemos fallar el guardado del partido en sí, que ya
    // quedó persistido: el próximo partido (o un recálculo manual) lo va a
    // corregir solo.
    let elo: unknown[] = []
    try {
      await recomputeElo(pool, groupId, seasonYearOf(result.rows[0].played_at))
      const eloResult = await pool.query(
        `select user_id, elo_before, elo_team_delta, elo_pica_delta, elo_after
         from match_elo where match_id = $1`,
        [result.rows[0].id],
      )
      elo = eloResult.rows.map(roundEloRow)
    } catch (err) {
      console.error('No se pudo recalcular el Elo después de guardar el partido', err)
    }

    // Reintento de un partido que ya se había guardado (conflicto por
    // client_id): el "do update" no cambia nada de verdad, pero nos deja
    // devolver la fila existente en la misma consulta en vez de una
    // segunda ida a la base. El Elo va aparte (para que la UI lo pueda
    // mostrar apenas termina el partido, sin esperar al historial).
    res.status(201).json({ ...result.rows[0], elo })
    return
  }

  if (req.method === 'PUT') {
    // Upsert del marcador de un partido en vivo: lo llama el dispositivo que
    // está jugando, solo, cada vez que cambia el resultado (ver
    // useLiveMatchSync) — nadie aprieta un botón aparte para esto.
    const b = req.body ?? {}
    const {
      id,
      teamAName,
      teamBName,
      teamAPlayerIds,
      teamBPlayerIds,
      teamAPlayerNames,
      teamBPlayerNames,
      scoreA,
      scoreB,
      scoreEvents,
      startedAt,
      picaPicaPlayed,
      picaPicaTotalA,
      picaPicaTotalB,
      picaPicaDuels,
    } = b

    const valid =
      typeof id === 'string' &&
      id.length > 0 &&
      id.length <= 100 &&
      typeof teamAName === 'string' &&
      typeof teamBName === 'string' &&
      Array.isArray(teamAPlayerIds) &&
      teamAPlayerIds.every((pid: unknown) => typeof pid === 'string' && UUID_RE.test(pid)) &&
      Array.isArray(teamBPlayerIds) &&
      teamBPlayerIds.every((pid: unknown) => typeof pid === 'string' && UUID_RE.test(pid)) &&
      Array.isArray(teamAPlayerNames) &&
      teamAPlayerNames.every((n: unknown) => typeof n === 'string') &&
      Array.isArray(teamBPlayerNames) &&
      teamBPlayerNames.every((n: unknown) => typeof n === 'string') &&
      typeof scoreA === 'number' &&
      typeof scoreB === 'number' &&
      (picaPicaTotalA === undefined || typeof picaPicaTotalA === 'number') &&
      (picaPicaTotalB === undefined || typeof picaPicaTotalB === 'number')

    if (!valid) {
      res.status(400).json({ error: 'Datos de partido en vivo inválidos' })
      return
    }

    // Igual que al guardar un partido terminado: el grupo se resuelve de
    // quién está jugando, nunca de un group_id que mande el cliente.
    const groupId = await getUserGroupId(pool, teamAPlayerIds[0])
    if (!groupId) {
      res.status(400).json({ error: 'Jugador desconocido' })
      return
    }

    await pool.query(
      `insert into live_matches (
         id, team_a_name, team_b_name, team_a_player_names, team_b_player_names, score_a, score_b,
         score_events, started_at, pica_pica_played, pica_pica_total_a, pica_pica_total_b, updated_at, group_id,
         pica_pica_duels
       )
       values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12, now(), $13, $14::jsonb)
       on conflict (id) do update set
         team_a_name = excluded.team_a_name,
         team_b_name = excluded.team_b_name,
         team_a_player_names = excluded.team_a_player_names,
         team_b_player_names = excluded.team_b_player_names,
         score_a = excluded.score_a,
         score_b = excluded.score_b,
         score_events = excluded.score_events,
         started_at = coalesce(excluded.started_at, live_matches.started_at),
         pica_pica_played = excluded.pica_pica_played,
         pica_pica_total_a = excluded.pica_pica_total_a,
         pica_pica_total_b = excluded.pica_pica_total_b,
         pica_pica_duels = excluded.pica_pica_duels,
         updated_at = now()`,
      [
        id,
        teamAName,
        teamBName,
        teamAPlayerNames,
        teamBPlayerNames,
        scoreA,
        scoreB,
        JSON.stringify(Array.isArray(scoreEvents) ? scoreEvents : []),
        typeof startedAt === 'string' ? startedAt : null,
        !!picaPicaPlayed,
        picaPicaTotalA || 0,
        picaPicaTotalB || 0,
        groupId,
        JSON.stringify(liveDuels(picaPicaDuels)),
      ],
    )
    res.status(200).json({ ok: true })
    return
  }

  if (req.method === 'DELETE') {
    // Avisa que un partido dejó de estar en vivo (terminó o se descartó).
    const id = typeof req.query.id === 'string' ? req.query.id : ''
    if (!id) {
      res.status(400).json({ error: 'Falta id' })
      return
    }
    await pool.query('delete from live_matches where id = $1', [id])
    await pool.query('delete from match_messages where match_id = $1', [id])
    res.status(204).end()
    return
  }

  if (req.method === 'GET') {
    // ?widget=<clave>: últimos partidos del grupo, para el widget del celular.
    // La clave es de solo lectura y no es de ningún usuario.
    if (req.query.widget !== undefined) {
      const key = typeof req.query.widget === 'string' ? req.query.widget : ''
      const widgetGroup = WIDGET_KEY_RE.test(key)
        ? await pool.query<{ id: string }>('select id from groups where widget_key = $1', [key])
        : { rows: [] }
      if (widgetGroup.rows.length === 0) {
        res.status(404).json({ error: 'Este link ya no sirve' })
        return
      }
      const latest = await pool.query<WidgetMatchRow>(
        `select played_at, team_a_player_names, team_b_player_names, score_a, score_b, winner
         from matches where group_id = $1 order by played_at desc limit ${WIDGET_MATCH_LIMIT}`,
        [widgetGroup.rows[0].id],
      )
      res.status(200).json({ matches: latest.rows.map(toWidgetMatch) })
      return
    }

    if (req.query.matchMessages === '1') {
      const matchId = typeof req.query.matchId === 'string' ? req.query.matchId : ''
      if (!isValidMatchId(matchId)) {
        res.status(400).json({ error: 'Falta matchId' })
        return
      }
      const groupId = await getUserGroupId(pool, req.query.userId)
      if (!groupId) {
        res.status(400).json({ error: 'Falta userId' })
        return
      }
      const messagesResult = await pool.query(
        `select id, match_id, user_id, user_name, content, created_at
         from match_messages
         where match_id = $1 and group_id = $2
         order by created_at asc
         limit 200`,
        [matchId, groupId],
      )
      res.status(200).json(messagesResult.rows)
      return
    }

    if (req.query.live === '1') {
      const groupId = await getUserGroupId(pool, req.query.userId)
      if (!groupId) {
        res.status(400).json({ error: 'Falta userId' })
        return
      }
      // Limpieza oportunista: un partido abandonado sin terminar (se cerró
      // la app a mitad de partida) no debería quedar "en vivo" para
      // siempre, así que lo que no se actualiza en 6hs se descarta acá
      // mismo en vez de necesitar un cron aparte. Los comentarios de un
      // partido que ya no está en vivo (por esto o por el DELETE normal) se
      // barren igual, por si ese DELETE no llegó a avisar.
      await pool.query("delete from live_matches where updated_at < now() - interval '6 hours'")
      await pool.query('delete from match_messages where match_id not in (select id from live_matches)')
      const liveResult = await pool.query(
        `select lm.id, lm.team_a_name, lm.team_b_name, lm.team_a_player_names, lm.team_b_player_names,
                lm.score_a, lm.score_b, lm.score_events, lm.started_at, lm.updated_at,
                lm.pica_pica_played, lm.pica_pica_total_a, lm.pica_pica_total_b, lm.pica_pica_duels,
                coalesce(mc.cnt, 0)::int as message_count
         from live_matches lm
         left join (select match_id, count(*) as cnt from match_messages group by match_id) mc on mc.match_id = lm.id
         where lm.group_id = $1
         order by lm.updated_at desc`,
        [groupId],
      )
      res.status(200).json(liveResult.rows)
      return
    }

    // Detalle de un partido puntual por id (ej. desde las tarjetas de
    // "batacazo"/"paliza" del resumen de temporada, que solo tienen el id):
    // el filtro real no es por jugador, pero sí hace falta resolver el
    // grupo de quien pregunta para no dejar ver un partido de otro grupo
    // aunque alguien se consiga su id.
    const singleId = typeof req.query.id === 'string' ? req.query.id : ''
    if (singleId) {
      if (!UUID_RE.test(singleId)) {
        res.status(400).json({ error: 'Id inválido' })
        return
      }
      const singleGroupId = await getUserGroupId(pool, req.query.userId)
      if (!singleGroupId) {
        res.status(400).json({ error: 'Falta userId' })
        return
      }
      const matchResult = await pool.query('select * from matches where id = $1 and group_id = $2', [
        singleId,
        singleGroupId,
      ])
      if (matchResult.rows.length === 0) {
        res.status(404).json({ error: 'No encontrado' })
        return
      }
      const eloResult = await pool.query(
        `select user_id, elo_before, elo_team_delta, elo_pica_delta, elo_after
         from match_elo where match_id = $1`,
        [singleId],
      )
      res.status(200).json({ ...matchResult.rows[0], elo: eloResult.rows.map(roundEloRow) })
      return
    }

    const userId = typeof req.query.userId === 'string' ? req.query.userId : ''
    if (!userId || !UUID_RE.test(userId)) {
      res.status(400).json({ error: 'Falta userId' })
      return
    }
    const groupId = await getUserGroupId(pool, userId)
    if (!groupId) {
      res.status(400).json({ error: 'Falta userId' })
      return
    }
    // scope=all trae los últimos partidos de todos los jugadores (para el
    // historial general); el default sigue filtrando solo los del usuario
    // (lo sigue usando el perfil para calcular sus propias estadísticas).
    // player filtra por cualquier jugador puntual (buscador del historial) y
    // gana por sobre scope si viene: es el mismo filtro de "partidos donde
    // jugó tal id", solo que con un id distinto al de quien pregunta.
    // against (solo tiene efecto junto con player) arma el cara a cara:
    // partidos donde player y against jugaron en equipos contrarios.
    const playerParam = typeof req.query.player === 'string' ? req.query.player : ''
    const player = UUID_RE.test(playerParam) ? playerParam : null
    const againstParam = typeof req.query.against === 'string' ? req.query.against : ''
    const against = player && UUID_RE.test(againstParam) ? againstParam : null
    const scope = req.query.scope === 'all' ? 'all' : 'mine'
    const filterId = player ?? (scope === 'mine' ? userId : null)

    let result
    if (player && against) {
      result = await pool.query(
        `select * from matches
         where group_id = $1
           and (($2 = any(team_a_player_ids) and $3 = any(team_b_player_ids))
            or ($2 = any(team_b_player_ids) and $3 = any(team_a_player_ids)))
         order by played_at desc
         limit ${MATCH_LIST_LIMIT}`,
        [groupId, player, against],
      )
    } else if (filterId) {
      result = await pool.query(
        `select * from matches
         where group_id = $1
           and ($2 = any(team_a_player_ids) or $2 = any(team_b_player_ids))
         order by played_at desc
         limit ${MATCH_LIST_LIMIT}`,
        [groupId, filterId],
      )
    } else {
      result = await pool.query(
        `select * from matches where group_id = $1 order by played_at desc limit ${MATCH_LIST_LIMIT}`,
        [groupId],
      )
    }

    // El Elo de cada partido va aparte (una sola consulta para todos, no
    // una por partido) para que el detalle de cada uno lo tenga sin un viaje
    // extra al servidor.
    const matchIds = result.rows.map((m) => m.id)
    const eloByMatch = new Map<string, unknown[]>()
    if (matchIds.length > 0) {
      const eloResult = await pool.query(
        `select match_id, user_id, elo_before, elo_team_delta, elo_pica_delta, elo_after
         from match_elo where match_id = any($1::uuid[])`,
        [matchIds],
      )
      for (const row of eloResult.rows) {
        const rounded = roundEloRow(row)
        const list = eloByMatch.get(row.match_id)
        if (list) list.push(rounded)
        else eloByMatch.set(row.match_id, [rounded])
      }
    }
    res.status(200).json(result.rows.map((m) => ({ ...m, elo: eloByMatch.get(m.id) ?? [] })))
    return
  }

  res.status(405).json({ error: 'Method not allowed' })
}
