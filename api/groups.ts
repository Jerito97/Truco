import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createHash, timingSafeEqual } from 'node:crypto'
import { getPool } from './_lib/db.js'
import { ensureSchema } from './_lib/ensureSchema.js'
import { getUserGroupId, requireGroupAdmin } from './_lib/requireAdmin.js'
import { generateInviteCode, inviteCodeExpiry, INVITE_CODE_RE } from './_lib/inviteCode.js'
import { logAdminAction } from './_lib/auditLog.js'
import { UUID_RE } from './_lib/validation.js'

// Hasheamos antes de comparar para que timingSafeEqual (que exige buffers del
// mismo largo) sirva también cuando el código ingresado tiene otra longitud
// que ADMIN_CODE, sin filtrar esa diferencia de longitud por timing.
function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}

const MAX_NAME_LENGTH = 40
const MAX_GROUP_NAME_LENGTH = 60

function validGroupName(name: unknown): name is string {
  return typeof name === 'string' && name.trim().length > 0 && name.trim().length <= MAX_GROUP_NAME_LENGTH
}

function validUserName(name: unknown): name is string {
  return typeof name === 'string' && name.trim().length > 0 && name.trim().length <= MAX_NAME_LENGTH
}

interface GroupRow {
  id: string
  name: string
  emoji: string | null
  color: string | null
  invite_code: string
  invite_code_expires_at: string
  created_by: string | null
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  await ensureSchema()
  const pool = getPool()

  if (req.method === 'GET') {
    // ?code=XXXXXXXX: lookup público para la pantalla de "Te estás uniendo a
    // [nombre] (creado por [admin])" — conocer el código ya es la única
    // credencial que hace falta (mismo nivel de confianza que el resto de la
    // app, sin contraseñas). Devuelve también la lista de usuarios activos
    // del grupo, para elegir uno existente en vez de crear uno nuevo.
    const code = typeof req.query.code === 'string' ? req.query.code.toUpperCase() : ''
    if (code) {
      if (!INVITE_CODE_RE.test(code)) {
        res.status(400).json({ error: 'Código inválido' })
        return
      }
      const groupResult = await pool.query<GroupRow>(
        'select id, name, emoji, color, invite_code, invite_code_expires_at, created_by from groups where invite_code = $1',
        [code],
      )
      const group = groupResult.rows[0]
      if (!group) {
        res.status(404).json({ error: 'No existe ningún grupo con ese código' })
        return
      }
      if (new Date(group.invite_code_expires_at) <= new Date()) {
        res.status(410).json({ error: 'Este código venció. Pedile uno nuevo al admin del grupo.' })
        return
      }
      const creatorResult = group.created_by
        ? await pool.query<{ name: string }>('select name from users where id = $1', [group.created_by])
        : { rows: [] as { name: string }[] }
      const membersResult = await pool.query<{ id: string; name: string }>(
        `select u.id, u.name from users u
         join group_members gm on gm.group_id = u.group_id and gm.user_id = u.id
         where u.group_id = $1 and gm.status = 'activo'
         order by u.name_lower`,
        [group.id],
      )
      res.status(200).json({
        id: group.id,
        name: group.name,
        emoji: group.emoji,
        color: group.color,
        createdByName: creatorResult.rows[0]?.name ?? null,
        members: membersResult.rows,
      })
      return
    }

    // ?id=<groupId>: info pública básica (para refrescar el encabezado y el
    // selector de "mis grupos" — qué grupos son y su nombre/emoji/color lo
    // guarda cada dispositivo solo, ver useGroupMemberships).
    const id = typeof req.query.id === 'string' ? req.query.id : ''
    if (id) {
      if (!UUID_RE.test(id)) {
        res.status(400).json({ error: 'Grupo inválido' })
        return
      }
      const result = await pool.query<{ id: string; name: string; emoji: string | null; color: string | null }>(
        'select id, name, emoji, color from groups where id = $1',
        [id],
      )
      if (result.rows.length === 0) {
        res.status(404).json({ error: 'Grupo no encontrado' })
        return
      }

      // ?requesterId=<admin>: panel de administrador completo (miembros con
      // rol/estado, código vigente y vencimiento).
      const requesterId = typeof req.query.requesterId === 'string' ? req.query.requesterId : ''
      if (requesterId) {
        const adminGroupId = await requireGroupAdmin(pool, requesterId)
        if (adminGroupId !== id) {
          res.status(403).json({ error: 'No autorizado' })
          return
        }
        const fullGroup = await pool.query<GroupRow>(
          'select id, name, emoji, color, invite_code, invite_code_expires_at, created_by from groups where id = $1',
          [id],
        )
        const members = await pool.query(
          `select u.id, u.name, gm.role, gm.status, gm.joined_at
           from group_members gm
           join users u on u.id = gm.user_id
           where gm.group_id = $1
           order by (gm.status = 'activo') desc, gm.role = 'admin' desc, u.name_lower`,
          [id],
        )
        res.status(200).json({
          ...result.rows[0],
          inviteCode: fullGroup.rows[0].invite_code,
          inviteCodeExpiresAt: fullGroup.rows[0].invite_code_expires_at,
          members: members.rows,
        })
        return
      }

      res.status(200).json(result.rows[0])
      return
    }

    // ?userId=<id>: a qué grupo pertenece ese usuario (info pública básica).
    // Sirve para migrar sola una sesión de antes de que existieran los
    // grupos (el dispositivo solo tenía un usuario guardado, sin saber de
    // ningún grupo) y para refrescar el grupo actual sin tener que guardar
    // su id aparte.
    const userId = typeof req.query.userId === 'string' ? req.query.userId : ''
    if (userId) {
      if (!UUID_RE.test(userId)) {
        res.status(400).json({ error: 'Usuario inválido' })
        return
      }
      const ownGroupId = await getUserGroupId(pool, userId)
      if (!ownGroupId) {
        res.status(404).json({ error: 'Usuario no encontrado' })
        return
      }
      const result = await pool.query<{ id: string; name: string; emoji: string | null; color: string | null }>(
        'select id, name, emoji, color from groups where id = $1',
        [ownGroupId],
      )
      res.status(200).json(result.rows[0])
      return
    }

    res.status(400).json({ error: 'Falta code, id o userId' })
    return
  }

  // POST: todas las acciones de escritura, despachadas por action (mismo
  // criterio que api/matches.ts) para no sumar un archivo más al tope de 12
  // funciones serverless de Vercel Hobby.
  const action = req.body?.action

  if (action === 'create') {
    const name = req.body?.name
    const creatorName = req.body?.creatorName
    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.slice(0, 8) : null
    const color = typeof req.body?.color === 'string' ? req.body.color.slice(0, 20) : null
    if (!validGroupName(name) || !validUserName(creatorName)) {
      res.status(400).json({ error: 'Nombre de grupo o de usuario inválido' })
      return
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const code = generateInviteCode()
      const expiresAt = inviteCodeExpiry()
      const groupResult = await client.query<{ id: string }>(
        `insert into groups (name, emoji, color, invite_code, invite_code_expires_at)
         values ($1, $2, $3, $4, $5)
         returning id`,
        [(name as string).trim(), emoji, color, code, expiresAt],
      )
      const groupId = groupResult.rows[0].id
      const userResult = await client.query(
        `insert into users (name, group_id, is_admin) values ($1, $2, true)
         returning id, name, created_at, is_admin`,
        [(creatorName as string).trim(), groupId],
      )
      const userId = userResult.rows[0].id
      await client.query('update groups set created_by = $1 where id = $2', [userId, groupId])
      await client.query(
        `insert into group_members (group_id, user_id, role, status) values ($1, $2, 'admin', 'activo')`,
        [groupId, userId],
      )
      await client.query('COMMIT')
      res.status(201).json({
        group: { id: groupId, name: (name as string).trim(), emoji, color, inviteCode: code, inviteCodeExpiresAt: expiresAt },
        user: userResult.rows[0],
      })
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      client.release()
    }
    return
  }

  if (action === 'join') {
    const code = typeof req.body?.code === 'string' ? req.body.code.toUpperCase() : ''
    if (!INVITE_CODE_RE.test(code)) {
      res.status(400).json({ error: 'Código inválido' })
      return
    }
    const groupResult = await pool.query<GroupRow>(
      'select id, name, emoji, color, invite_code_expires_at from groups where invite_code = $1',
      [code],
    )
    const group = groupResult.rows[0]
    if (!group) {
      res.status(404).json({ error: 'No existe ningún grupo con ese código' })
      return
    }
    if (new Date(group.invite_code_expires_at) <= new Date()) {
      res.status(410).json({ error: 'Este código venció. Pedile uno nuevo al admin del grupo.' })
      return
    }
    const groupInfo = { id: group.id, name: group.name, emoji: group.emoji, color: group.color }

    const existingUserId = req.body?.existingUserId
    const newUserName = req.body?.newUserName
    if (existingUserId !== undefined) {
      if (typeof existingUserId !== 'string' || !UUID_RE.test(existingUserId)) {
        res.status(400).json({ error: 'Usuario inválido' })
        return
      }
      const member = await pool.query(
        `select u.id, u.name, u.created_at, u.is_admin from users u
         join group_members gm on gm.group_id = u.group_id and gm.user_id = u.id
         where u.id = $1 and u.group_id = $2 and gm.status = 'activo'`,
        [existingUserId, group.id],
      )
      if (member.rows.length === 0) {
        res.status(404).json({ error: 'Ese usuario no pertenece a este grupo' })
        return
      }
      res.status(200).json({ group: groupInfo, user: member.rows[0] })
      return
    }

    if (!validUserName(newUserName)) {
      res.status(400).json({ error: 'Nombre inválido' })
      return
    }
    const clash = await pool.query('select id from users where group_id = $1 and name_lower = lower($2) limit 1', [
      group.id,
      newUserName,
    ])
    if (clash.rows.length > 0) {
      res.status(409).json({ error: 'Ya hay otro usuario con ese nombre en este grupo' })
      return
    }
    const created = await pool.query(
      'insert into users (name, group_id) values ($1, $2) returning id, name, created_at, is_admin',
      [(newUserName as string).trim(), group.id],
    )
    await pool.query(`insert into group_members (group_id, user_id, role, status) values ($1, $2, 'miembro', 'activo')`, [
      group.id,
      created.rows[0].id,
    ])
    res.status(201).json({ group: groupInfo, user: created.rows[0] })
    return
  }

  // Puente temporal mientras no existe la pantalla de crear/unirse a un
  // grupo (Fase 3): reemplaza a api/admin/unlock.ts, que hacía lo mismo
  // pero solo tocaba el users.is_admin global — acá además hay que marcar
  // de admin DENTRO del grupo del usuario (group_members.role), que es lo
  // que de verdad autoriza las acciones de admin de acá en más.
  if (action === 'unlock_legacy_admin') {
    const adminCode = process.env.ADMIN_CODE
    if (!adminCode) {
      res.status(500).json({ error: 'No se configuró ADMIN_CODE en las variables de entorno de Vercel.' })
      return
    }
    const unlockUserId = req.body?.userId
    const code = typeof req.body?.code === 'string' ? req.body.code : ''
    if (typeof unlockUserId !== 'string' || !UUID_RE.test(unlockUserId)) {
      res.status(400).json({ error: 'Usuario inválido' })
      return
    }
    if (!safeEqual(code, adminCode)) {
      res.status(403).json({ error: 'Código incorrecto' })
      return
    }
    const unlockGroupId = await getUserGroupId(pool, unlockUserId)
    if (!unlockGroupId) {
      res.status(404).json({ error: 'Usuario no encontrado' })
      return
    }
    const updated = await pool.query(
      'update users set is_admin = true where id = $1 returning id, name, created_at, is_admin',
      [unlockUserId],
    )
    await pool.query(`update group_members set role = 'admin' where group_id = $1 and user_id = $2`, [
      unlockGroupId,
      unlockUserId,
    ])
    res.status(200).json(updated.rows[0])
    return
  }

  // "Salir del grupo" lo puede pedir cualquier miembro activo, no solo un
  // admin (a diferencia de todas las acciones de acá para abajo) — por eso
  // va aparte, resolviendo el grupo desde el propio usuario en vez de pedir
  // que ya sea admin.
  if (action === 'leave') {
    const requesterId = req.body?.requesterId
    const groupId = await getUserGroupId(pool, requesterId)
    if (!groupId) {
      res.status(403).json({ error: 'No autorizado' })
      return
    }
    const adminCount = await pool.query<{ count: number }>(
      `select count(*)::int as count from group_members where group_id = $1 and role = 'admin' and status = 'activo'`,
      [groupId],
    )
    const requesterRole = await pool.query<{ role: string }>(
      `select role from group_members where group_id = $1 and user_id = $2 and status = 'activo'`,
      [groupId, requesterId],
    )
    const isAdmin = requesterRole.rows[0]?.role === 'admin'
    if (isAdmin && adminCount.rows[0].count <= 1) {
      res.status(409).json({ error: 'Sos el único admin: nombrá a otro admin antes de salir del grupo' })
      return
    }
    await pool.query(`update group_members set status = 'ex_miembro' where group_id = $1 and user_id = $2`, [
      groupId,
      requesterId,
    ])
    await logAdminAction(pool, { actorUserId: requesterId, groupId, action: 'leave_group', targetId: requesterId })
    res.status(204).end()
    return
  }

  // Todas las acciones de acá para abajo las puede hacer solo un admin del
  // grupo sobre el que actúan.
  const requesterId = req.body?.requesterId
  const groupId = await requireGroupAdmin(pool, requesterId)
  if (!groupId) {
    res.status(403).json({ error: 'No autorizado' })
    return
  }

  if (action === 'regenerate_code') {
    const code = generateInviteCode()
    const expiresAt = inviteCodeExpiry()
    await pool.query('update groups set invite_code = $1, invite_code_expires_at = $2 where id = $3', [
      code,
      expiresAt,
      groupId,
    ])
    await logAdminAction(pool, { actorUserId: requesterId, groupId, action: 'regenerate_invite_code' })
    res.status(200).json({ inviteCode: code, inviteCodeExpiresAt: expiresAt })
    return
  }

  if (action === 'rename') {
    const name = req.body?.name
    const emoji = req.body?.emoji
    const color = req.body?.color
    if (name === undefined && emoji === undefined && color === undefined) {
      res.status(400).json({ error: 'Nada para actualizar' })
      return
    }
    if (name !== undefined && !validGroupName(name)) {
      res.status(400).json({ error: 'Nombre de grupo inválido' })
      return
    }
    const updated = await pool.query(
      `update groups set
         name = coalesce($1, name),
         emoji = coalesce($2, emoji),
         color = coalesce($3, color)
       where id = $4
       returning id, name, emoji, color`,
      [
        name !== undefined ? (name as string).trim() : null,
        typeof emoji === 'string' ? emoji.slice(0, 8) : null,
        typeof color === 'string' ? color.slice(0, 20) : null,
        groupId,
      ],
    )
    await logAdminAction(pool, { actorUserId: requesterId, groupId, action: 'rename_group', details: updated.rows[0] })
    res.status(200).json(updated.rows[0])
    return
  }

  if (action === 'promote') {
    const targetUserId = req.body?.targetUserId
    if (typeof targetUserId !== 'string' || !UUID_RE.test(targetUserId)) {
      res.status(400).json({ error: 'Usuario inválido' })
      return
    }
    const target = await getUserGroupId(pool, targetUserId)
    if (target !== groupId) {
      res.status(404).json({ error: 'Ese usuario no pertenece a este grupo' })
      return
    }
    await pool.query(`update group_members set role = 'admin' where group_id = $1 and user_id = $2`, [
      groupId,
      targetUserId,
    ])
    await pool.query('update users set is_admin = true where id = $1', [targetUserId])
    await logAdminAction(pool, { actorUserId: requesterId, groupId, action: 'promote_admin', targetId: targetUserId })
    res.status(204).end()
    return
  }

  if (action === 'kick') {
    const targetUserId = req.body?.targetUserId
    if (typeof targetUserId !== 'string' || !UUID_RE.test(targetUserId)) {
      res.status(400).json({ error: 'Usuario inválido' })
      return
    }
    const target = await getUserGroupId(pool, targetUserId)
    if (target !== groupId) {
      res.status(404).json({ error: 'Ese usuario no pertenece a este grupo' })
      return
    }
    // Nunca se borra nada: queda como "ex miembro" con sus partidos y su
    // Elo intactos (solo deja de aparecer como activo del grupo).
    await pool.query(`update group_members set status = 'ex_miembro' where group_id = $1 and user_id = $2`, [
      groupId,
      targetUserId,
    ])
    await logAdminAction(pool, { actorUserId: requesterId, groupId, action: 'kick_member', targetId: targetUserId })
    res.status(204).end()
    return
  }

  res.status(400).json({ error: 'Acción no reconocida' })
}
