import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getPool } from '../_lib/db.js'
import { ensureSchema } from '../_lib/ensureSchema.js'
import { recomputeElo } from '../_lib/eloRecompute.js'
import { isAdmin } from '../_lib/requireAdmin.js'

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
  if (!(await isAdmin(pool, requesterId))) {
    res.status(403).json({ error: 'No autorizado' })
    return
  }

  if (req.method === 'POST') {
    if (req.body?.action !== 'recompute-elo') {
      res.status(400).json({ error: 'Acción no reconocida' })
      return
    }
    const summary = await recomputeElo(pool)
    res.status(200).json(summary)
    return
  }

  const result = await pool.query(
    `select m.*, u.name as recorded_by_name
     from matches m
     left join users u on u.id = m.recorded_by_user_id
     order by m.played_at desc
     limit 200`,
  )
  res.status(200).json(result.rows)
}
