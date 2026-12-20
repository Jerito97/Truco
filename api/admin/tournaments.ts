import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getPool } from '../_lib/db.js'
import { ensureSchema } from '../_lib/ensureSchema.js'
import { requireGroupAdmin } from '../_lib/requireAdmin.js'
import { logAdminAction } from '../_lib/auditLog.js'
import { UUID_RE } from '../_lib/validation.js'

// Sin [id].ts aparte (ver el mismo comentario en api/matches.ts y
// api/streaks.ts): el plan Hobby de Vercel tiene un tope de 12 funciones
// serverless y ya estábamos justo en el límite, así que listar y borrar un
// torneo puntual viven en el mismo archivo que el listado.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'DELETE') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  await ensureSchema()
  const pool = getPool()

  const requesterId = typeof req.query.requesterId === 'string' ? req.query.requesterId : ''
  const groupId = await requireGroupAdmin(pool, requesterId)
  if (!groupId) {
    res.status(403).json({ error: 'No autorizado' })
    return
  }

  if (req.method === 'DELETE') {
    const id = typeof req.query.id === 'string' ? req.query.id : ''
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Torneo inválido' })
      return
    }
    const deleted = await pool.query('delete from tournaments where id = $1 and group_id = $2 returning name', [
      id,
      groupId,
    ])
    if (deleted.rows.length > 0) {
      await logAdminAction(pool, {
        actorUserId: requesterId,
        groupId,
        action: 'delete_tournament',
        targetId: id,
        details: { name: deleted.rows[0].name },
      })
    }
    res.status(204).end()
    return
  }

  // Sin el board (puede pesar bastante con muchos cruces): el panel de
  // administrador solo necesita listar, no mostrar el bracket entero.
  const result = await pool.query(
    `select id, name, format, status, teams, champion_team_index, created_by, created_at, finished_at
     from tournaments
     where group_id = $1
     order by created_at desc
     limit 100`,
    [groupId],
  )
  res.status(200).json(result.rows)
}
