import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getPool } from '../_lib/db.js'
import { ensureSchema } from '../_lib/ensureSchema.js'
import { getUserGroupId } from '../_lib/requireAdmin.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  await ensureSchema()
  const pool = getPool()

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
  const confirm = req.body?.confirm === true
  if (!name || name.length > 40) {
    res.status(400).json({ error: 'Nombre inválido' })
    return
  }

  // Un jugador nuevo se registra desde adentro de un partido ya armado por
  // alguien logueado (TeamPicker) o, la primera vez, desde la pantalla de
  // entrada sin sesión todavía: en ese segundo caso no hay requesterId, así
  // que cae en el grupo "Google" (ver supabase/migrations/..._backfill.sql),
  // el único que existe hasta que la Fase 3 sume crear/unirse a un grupo.
  const requesterId = typeof req.body?.requesterId === 'string' ? req.body.requesterId : ''
  let groupId = await getUserGroupId(pool, requesterId)
  if (!groupId) {
    const defaultGroup = await pool.query<{ id: string }>("select id from groups where name = 'Google' limit 1")
    groupId = defaultGroup.rows[0]?.id ?? null
  }
  if (!groupId) {
    res.status(500).json({ error: 'No se pudo determinar el grupo' })
    return
  }

  const existing = await pool.query(
    'select id, name, created_at, is_admin from users where group_id = $1 and name_lower = lower($2) limit 1',
    [groupId, name],
  )
  if (existing.rows.length > 0) {
    if (!confirm) {
      res.status(200).json({ exists: true, name: existing.rows[0].name })
      return
    }
    res.status(200).json({ exists: false, ...existing.rows[0] })
    return
  }

  try {
    const created = await pool.query(
      'insert into users (name, group_id) values ($1, $2) returning id, name, created_at, is_admin',
      [name, groupId],
    )
    res.status(201).json({ exists: false, ...created.rows[0] })
  } catch (err) {
    // Dos registros simultáneos con el mismo nombre pueden pasar el chequeo
    // de arriba antes de que ninguno de los dos haga commit: si el insert
    // choca con el índice único, tratamos esto igual que el caso normal de
    // "ya existe" en vez de dejar pasar un 500.
    const isUniqueViolation = typeof err === 'object' && err !== null && 'code' in err && err.code === '23505'
    if (!isUniqueViolation) throw err
    const existing = await pool.query('select name from users where group_id = $1 and name_lower = lower($2) limit 1', [
      groupId,
      name,
    ])
    res.status(200).json({ exists: true, name: existing.rows[0]?.name ?? name })
  }
}
