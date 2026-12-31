import type { Pool, PoolClient } from 'pg'
import { generateInviteCode, inviteCodeExpiry } from './inviteCode.js'
import { recomputeElo } from './eloRecompute.js'
import { seasonYearOf } from './seasonYear.js'

// Pasa un partido y su gente a un grupo nuevo, para cuando alguien usó un
// grupo ajeno para anotar un partido de otros amigos. Cada usuario vive en un
// solo grupo, así que quien se queda en el original aparece en el nuevo como
// un jugador aparte, con el mismo nombre.

export interface MovePlayer {
  id: string
  name: string
  // Tiene algo más en este grupo (otro partido, un torneo, o es admin): no se
  // puede ir sin romper eso, así que se queda sí o sí.
  mustStay: boolean
}

export interface MovePreview {
  players: MovePlayer[]
  recordedBy: string | null
}

interface MatchRow {
  team_a_player_ids: string[]
  team_b_player_ids: string[]
  pica_pica_rounds: { duels: { aId?: string; bId?: string }[] }[]
  recorded_by_user_id: string | null
  played_at: string
}

export class MoveError extends Error {}

async function loadMatch(db: Pool | PoolClient, groupId: string, matchId: string, lock: boolean): Promise<MatchRow> {
  const result = await db.query<MatchRow>(
    `select team_a_player_ids, team_b_player_ids, pica_pica_rounds, recorded_by_user_id, played_at
     from matches where id = $1 and group_id = $2${lock ? ' for update' : ''}`,
    [matchId, groupId],
  )
  if (!result.rows[0]) throw new MoveError('Ese partido ya no está en este grupo')
  const inTournament = await db.query('select 1 from tournaments where group_id = $1 and strpos(board::text, $2) > 0', [
    groupId,
    matchId,
  ])
  if (inTournament.rows.length > 0) throw new MoveError('Este partido es de un torneo: no se puede pasar a otro grupo')
  return result.rows[0]
}

async function loadPlayers(db: Pool | PoolClient, groupId: string, matchId: string, ids: string[]): Promise<MovePlayer[]> {
  const result = await db.query<MovePlayer>(
    `select u.id, u.name,
       (u.is_admin or u.is_super_admin
        or exists (select 1 from group_members gm where gm.user_id = u.id and gm.role = 'admin')
        or exists (select 1 from groups g where g.created_by = u.id)
        or exists (select 1 from matches m where m.id <> $2
                   and (u.id = any(m.team_a_player_ids) or u.id = any(m.team_b_player_ids) or m.recorded_by_user_id = u.id))
        or exists (select 1 from tournaments t where t.created_by = u.id or strpos(t.teams::text, u.id::text) > 0)
       ) as "mustStay"
     from users u where u.id = any($1::uuid[]) and u.group_id = $3
     order by array_position($1::uuid[], u.id)`,
    [ids, matchId, groupId],
  )
  if (result.rows.length !== ids.length) throw new MoveError('Alguno de los jugadores ya no está en este grupo')
  return result.rows
}

export async function previewMove(pool: Pool, groupId: string, matchId: string): Promise<MovePreview> {
  const match = await loadMatch(pool, groupId, matchId, false)
  const players = await loadPlayers(pool, groupId, matchId, [...match.team_a_player_ids, ...match.team_b_player_ids])
  return { players, recordedBy: match.recorded_by_user_id }
}

// Cambia los ids de jugadores de un partido según el mapa (los que no están
// en el mapa quedan igual).
export function remapMatchIds(match: Pick<MatchRow, 'team_a_player_ids' | 'team_b_player_ids' | 'pica_pica_rounds'>, ids: Map<string, string>) {
  const to = (id: string) => ids.get(id) ?? id
  return {
    teamA: match.team_a_player_ids.map(to),
    teamB: match.team_b_player_ids.map(to),
    rounds: match.pica_pica_rounds.map((r) => ({
      ...r,
      duels: r.duels.map((d) => ({ ...d, ...(d.aId ? { aId: to(d.aId) } : {}), ...(d.bId ? { bId: to(d.bId) } : {}) })),
    })),
  }
}

export async function moveMatchToNewGroup(
  pool: Pool,
  params: { groupId: string; matchId: string; name: string; stayIds: string[]; adminId: string },
): Promise<{ groupId: string; inviteCode: string; moved: string[]; stayed: string[]; eloOk: boolean }> {
  const { groupId, matchId, name, stayIds, adminId } = params
  const client = await pool.connect()
  let result: { groupId: string; inviteCode: string; moved: string[]; stayed: string[] }
  let playedAt: string
  try {
    await client.query('begin')
    const match = await loadMatch(client, groupId, matchId, true)
    playedAt = match.played_at
    const players = await loadPlayers(client, groupId, matchId, [...match.team_a_player_ids, ...match.team_b_player_ids])
    if (!players.some((p) => p.id === adminId)) throw new MoveError('El administrador tiene que ser uno de los jugadores')
    const staying = players.filter((p) => stayIds.includes(p.id))
    const leaving = players.filter((p) => !stayIds.includes(p.id))
    const stuck = leaving.filter((p) => p.mustStay).map((p) => p.name)
    if (stuck.length > 0) throw new MoveError(`No se puede ir del grupo porque tiene otras cosas acá: ${stuck.join(', ')}`)

    const inviteCode = generateInviteCode()
    const created = await client.query<{ id: string }>(
      `insert into groups (name, emoji, color, invite_code, invite_code_expires_at)
       select $1, emoji, color, $2, $3 from groups where id = $4 returning id`,
      [name, inviteCode, inviteCodeExpiry(), groupId],
    )
    const newGroupId = created.rows[0].id

    const leavingIds = leaving.map((p) => p.id)
    await client.query('delete from group_members where user_id = any($1::uuid[])', [leavingIds])
    await client.query('update users set group_id = $1, previous_tier = null, tier = null where id = any($2::uuid[])', [
      newGroupId,
      leavingIds,
    ])
    const ids = new Map(leavingIds.map((id) => [id, id]))
    for (const p of staying) {
      const copy = await client.query<{ id: string }>('insert into users (name, group_id) values ($1, $2) returning id', [
        p.name,
        newGroupId,
      ])
      ids.set(p.id, copy.rows[0].id)
    }
    const newAdminId = ids.get(adminId)
    await client.query(
      `insert into group_members (group_id, user_id, role, status)
       select $1, id, case when id = $3 then 'admin' else 'miembro' end, 'activo' from unnest($2::uuid[]) as id`,
      [newGroupId, [...ids.values()], newAdminId],
    )
    await client.query('update users set is_admin = true where id = $1', [newAdminId])
    await client.query('update groups set created_by = $1 where id = $2', [newAdminId, newGroupId])
    // Si el administrador nuevo se queda también en el original, su celular
    // tiene que enterarse de que además es otro jugador en el grupo nuevo.
    if (newAdminId !== adminId) {
      await client.query('update users set moved_to_user_id = $1 where id = $2', [newAdminId, adminId])
    }

    const moved = remapMatchIds(match, ids)
    await client.query('delete from match_elo where match_id = $1', [matchId])
    await client.query(
      `update matches set group_id = $1, team_a_player_ids = $2, team_b_player_ids = $3, pica_pica_rounds = $4::jsonb,
         recorded_by_user_id = $5 where id = $6`,
      [
        newGroupId,
        moved.teamA,
        moved.teamB,
        JSON.stringify(moved.rounds),
        (match.recorded_by_user_id && ids.get(match.recorded_by_user_id)) || null,
        matchId,
      ],
    )
    await client.query('commit')
    result = { groupId: newGroupId, inviteCode, moved: leaving.map((p) => p.name), stayed: staying.map((p) => p.name) }
  } catch (err) {
    await client.query('rollback').catch(() => {})
    throw err
  } finally {
    client.release()
  }

  // El movimiento ya quedó guardado: si esto falla, se arregla con
  // "Recalcular Elo" o con el próximo partido.
  try {
    const years = new Set([seasonYearOf(playedAt), seasonYearOf(new Date())])
    for (const g of [groupId, result.groupId]) for (const year of years) await recomputeElo(pool, g, year)
    return { ...result, eloOk: true }
  } catch (err) {
    console.error('No se pudo recalcular el Elo después de pasar el partido', err)
    return { ...result, eloOk: false }
  }
}
