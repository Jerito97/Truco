import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getPool } from '../_lib/db.js'
import { ensureSchema } from '../_lib/ensureSchema.js'
import { UUID_RE } from '../_lib/validation.js'
import { getUserGroupId } from '../_lib/requireAdmin.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'PATCH' && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  await ensureSchema()
  const pool = getPool()

  const id = typeof req.query.id === 'string' ? req.query.id : ''
  if (!UUID_RE.test(id)) {
    res.status(400).json({ error: 'Usuario inválido' })
    return
  }

  // Estado propio y liviano (is_admin, is_super_admin): lo usa el
  // dispositivo para notar que alguien lo nombró admin desde otro
  // dispositivo, y así poder mostrarle el tutorial de admin la próxima vez
  // que entra (ver useGroupTutorial). No hace falta ser uno mismo para
  // pedirlo: es el mismo nivel de confianza que ya tiene el resto de la app
  // (ids no adivinables).
  if (req.method === 'GET') {
    // group y movedTo: para que el celular se entere solo si a esta persona la
    // pasaron de grupo (ver api/_lib/moveMatch.ts y useSession).
    const result = await pool.query(
      `select u.id, u.name, u.is_admin, u.is_super_admin,
         (select json_build_object('id', g.id, 'name', g.name, 'emoji', g.emoji, 'color', g.color)
          from groups g where g.id = u.group_id) as "group",
         (select json_build_object(
            'group', json_build_object('id', g.id, 'name', g.name, 'emoji', g.emoji, 'color', g.color),
            'user', json_build_object('id', n.id, 'name', n.name, 'created_at', n.created_at, 'is_admin', n.is_admin))
          from users n
          join groups g on g.id = n.group_id
          join group_members gm on gm.user_id = n.id and gm.group_id = g.id and gm.status = 'activo'
          where n.id = u.moved_to_user_id) as "movedTo"
       from users u where u.id = $1`,
      [id],
    )
    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Usuario no encontrado' })
      return
    }
    res.status(200).json(result.rows[0])
    return
  }

  // Un usuario solo puede renombrarse a sí mismo (a diferencia del endpoint
  // de admin, acá no hace falta ser administrador).
  if (req.body?.requesterId !== id) {
    res.status(403).json({ error: 'No autorizado' })
    return
  }

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
  if (!name || name.length > 40) {
    res.status(400).json({ error: 'Nombre inválido' })
    return
  }

  const groupId = await getUserGroupId(pool, id)
  if (!groupId) {
    res.status(404).json({ error: 'Usuario no encontrado' })
    return
  }

  const clash = await pool.query(
    'select id from users where name_lower = lower($1) and id <> $2 and group_id = $3 limit 1',
    [name, id, groupId],
  )
  if (clash.rows.length > 0) {
    res.status(409).json({ error: 'Ya hay otro usuario con ese nombre' })
    return
  }

  const updated = await pool.query(
    'update users set name = $1 where id = $2 returning id, name, created_at, is_admin',
    [name, id],
  )
  if (updated.rows.length === 0) {
    res.status(404).json({ error: 'Usuario no encontrado' })
    return
  }
  res.status(200).json(updated.rows[0])
}
