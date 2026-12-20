import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getPool } from '../_lib/db.js'
import { ensureSchema } from '../_lib/ensureSchema.js'
import { recomputeElo } from '../_lib/eloRecompute.js'
import { requireGroupAdmin } from '../_lib/requireAdmin.js'
import { logAdminAction } from '../_lib/auditLog.js'

const MATCHES_PAGE_SIZE = 100

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  await ensureSchema()
  const pool = getPool()

  const requesterId =
    req.method === 'GET'
      ? typeof req.query.requesterId === 'string'
        ? req.query.requesterId
        : ''
      : typeof req.body?.requesterId === 'string'
        ? req.body.requesterId
        : ''
  const groupId = await requireGroupAdmin(pool, requesterId)
  if (!groupId) {
    res.status(403).json({ error: 'No autorizado' })
    return
  }

  if (req.method === 'POST') {
    if (req.body?.action !== 'recompute-elo') {
      res.status(400).json({ error: 'Acción no reconocida' })
      return
    }
    const summary = await recomputeElo(pool, groupId)
    await logAdminAction(pool, {
      actorUserId: requesterId,
      groupId,
      action: 'recompute_elo',
      details: { ...summary },
    })
    res.status(200).json(summary)
    return
  }

  // Sin un archivo aparte para el registro de actividad (mismo motivo que
  // api/admin/tournaments.ts): va colgado acá con ?resource=activity.
  if (req.query.resource === 'activity') {
    const activityOffsetParam = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0
    const activityOffset = Number.isInteger(activityOffsetParam) && activityOffsetParam >= 0 ? activityOffsetParam : 0
    const activityResult = await pool.query(
      `select l.*, u.name as actor_name
       from admin_audit_log l
       left join users u on u.id = l.actor_user_id
       where l.group_id = $1
       order by l.created_at desc
       limit $2 offset $3`,
      [groupId, MATCHES_PAGE_SIZE + 1, activityOffset],
    )
    const activityHasMore = activityResult.rows.length > MATCHES_PAGE_SIZE
    res.status(200).json({ entries: activityResult.rows.slice(0, MATCHES_PAGE_SIZE), hasMore: activityHasMore })
    return
  }

  const offsetParam = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0
  const offset = Number.isInteger(offsetParam) && offsetParam >= 0 ? offsetParam : 0

  const result = await pool.query(
    `select m.*, u.name as recorded_by_name
     from matches m
     left join users u on u.id = m.recorded_by_user_id
     where m.group_id = $1
     order by m.played_at desc
     limit $2 offset $3`,
    [groupId, MATCHES_PAGE_SIZE + 1, offset],
  )
  const hasMore = result.rows.length > MATCHES_PAGE_SIZE
  res.status(200).json({ matches: result.rows.slice(0, MATCHES_PAGE_SIZE), hasMore })
}
