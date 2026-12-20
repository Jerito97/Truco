import type { Pool } from 'pg'
import { UUID_RE } from './validation.js'

// Resuelve a qué grupo pertenece un usuario (o null si no existe). Server-
// side, nunca confiando en un group_id que mande el cliente: cada usuario
// vive en un solo grupo, así que esto es la fuente de verdad de "para qué
// grupo es esta acción" en cualquier endpoint que reciba un userId/
// requesterId.
export async function getUserGroupId(pool: Pool, userId: unknown): Promise<string | null> {
  if (typeof userId !== 'string' || !UUID_RE.test(userId)) return null
  const result = await pool.query('select group_id from users where id = $1', [userId])
  return result.rows[0]?.group_id ?? null
}

// Admin por grupo (reemplaza al viejo admin global con ADMIN_CODE): devuelve
// el group_id resuelto si requesterId es admin activo de ESE grupo, o null
// si no lo es (no existe, no es admin ahí, o quedó como ex miembro).
export async function requireGroupAdmin(pool: Pool, requesterId: unknown): Promise<string | null> {
  if (typeof requesterId !== 'string' || !UUID_RE.test(requesterId)) return null
  const result = await pool.query(
    `select gm.group_id from group_members gm
     where gm.user_id = $1 and gm.role = 'admin' and gm.status = 'activo'`,
    [requesterId],
  )
  return result.rows[0]?.group_id ?? null
}

// Por encima de cualquier admin de grupo: users.is_super_admin, una fila
// puntual marcada a mano en la base (ver comentario en ensureSchema.ts). No
// depende del grupo donde esté parado ahora el usuario.
export async function requireSuperAdmin(pool: Pool, requesterId: unknown): Promise<boolean> {
  if (typeof requesterId !== 'string' || !UUID_RE.test(requesterId)) return false
  const result = await pool.query('select is_super_admin from users where id = $1', [requesterId])
  return result.rows[0]?.is_super_admin === true
}
