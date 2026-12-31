import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createHash, timingSafeEqual } from 'node:crypto'
import { getPool } from './_lib/db.js'
import { ensureSchema } from './_lib/ensureSchema.js'
import { getUserGroupId, requireGroupAdmin, requireSuperAdmin } from './_lib/requireAdmin.js'
import { generateInviteCode, inviteCodeExpiry, INVITE_CODE_RE } from './_lib/inviteCode.js'
import { logAdminAction } from './_lib/auditLog.js'
import { generateWidgetKey } from './_lib/widget.js'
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

      // ?memberId=<uuid>: solo el código de invitación y su vencimiento, para
      // CUALQUIER miembro activo del grupo (no hace falta ser admin) — así,
      // si alguien pierde el acceso, cualquier compañero del grupo le puede
      // pasar el código para que vuelva a entrar.
      const memberId = typeof req.query.memberId === 'string' ? req.query.memberId : ''
      if (memberId) {
        if (!UUID_RE.test(memberId)) {
          res.status(400).json({ error: 'Usuario inválido' })
          return
        }
        const isActiveMember = await pool.query(
          `select 1 from group_members where group_id = $1 and user_id = $2 and status = 'activo'`,
          [id, memberId],
        )
        if (isActiveMember.rows.length === 0) {
          res.status(403).json({ error: 'No autorizado' })
          return
        }
        const codeRow = await pool.query<{ invite_code: string; invite_code_expires_at: string }>(
          'select invite_code, invite_code_expires_at from groups where id = $1',
          [id],
        )
        res.status(200).json({
          inviteCode: codeRow.rows[0].invite_code,
          inviteCodeExpiresAt: codeRow.rows[0].invite_code_expires_at,
        })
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
        const fullGroup = await pool.query<GroupRow & { widget_key: string | null }>(
          'select id, name, emoji, color, invite_code, invite_code_expires_at, created_by, widget_key from groups where id = $1',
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
          widgetKey: fullGroup.rows[0].widget_key,
          members: members.rows,
        })
        return
      }

      res.status(200).json(result.rows[0])
      return
    }

    // ?superAdmin=1&requesterId=<uuid>: lista de TODOS los grupos que
    // existen, para quien tiene users.is_super_admin (ver requireAdmin.ts) —
    // no depende de a qué grupo pertenece ni de ser admin de ninguno.
    if (req.query.superAdmin === '1') {
      const requesterId = typeof req.query.requesterId === 'string' ? req.query.requesterId : ''
      if (!(await requireSuperAdmin(pool, requesterId))) {
        res.status(403).json({ error: 'No autorizado' })
        return
      }
      const groupsResult = await pool.query(
        `select
           g.id, g.name, g.emoji, g.color, g.created_at,
           (select count(*) from group_members gm where gm.group_id = g.id and gm.status = 'activo') as member_count,
           (select count(*) from matches m where m.group_id = g.id) as match_count
         from groups g
         order by g.created_at desc`,
      )
      res.status(200).json(groupsResult.rows)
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

  // Borrado total de un grupo (única excepción real a "nada se borra
  // nunca": existe solo para que quien mantiene la app pueda limpiar grupos
  // de prueba sin que queden ocupando lugar para siempre). Gateado por
  // requireSuperAdmin, no por requireGroupAdmin: no hace falta pertenecer
  // al grupo que se borra.
  if (action === 'super_admin_delete_group') {
    const requesterId = req.body?.requesterId
    if (!(await requireSuperAdmin(pool, requesterId))) {
      res.status(403).json({ error: 'No autorizado' })
      return
    }
    const targetGroupId = req.body?.groupId
    if (typeof targetGroupId !== 'string' || !UUID_RE.test(targetGroupId)) {
      res.status(400).json({ error: 'Grupo inválido' })
      return
    }
    const target = await pool.query<{
      name: string
      member_count: string
      match_count: string
    }>(
      `select g.name,
         (select count(*) from group_members gm where gm.group_id = g.id) as member_count,
         (select count(*) from matches m where m.group_id = g.id) as match_count
       from groups g where g.id = $1`,
      [targetGroupId],
    )
    if (target.rows.length === 0) {
      res.status(404).json({ error: 'Grupo no encontrado' })
      return
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      // El audit log tiene que sobrevivir al grupo que borra (por eso
      // group_id es nullable ahí): se desvincula en vez de borrarse.
      await client.query('update admin_audit_log set group_id = null where group_id = $1', [targetGroupId])
      await client.query('delete from match_messages where group_id = $1', [targetGroupId])
      // Borrar matches cascadea match_elo (FK on delete cascade a matches.id).
      await client.query('delete from matches where group_id = $1', [targetGroupId])
      await client.query('delete from live_matches where group_id = $1', [targetGroupId])
      await client.query('delete from tournaments where group_id = $1', [targetGroupId])
      // groups.created_by apunta a un user: hay que soltarlo antes de poder
      // borrar los usuarios del grupo.
      await client.query('update groups set created_by = null where id = $1', [targetGroupId])
      // Borrar los usuarios cascadea sus filas de group_members (FK on
      // delete cascade a users.id).
      await client.query('delete from users where group_id = $1', [targetGroupId])
      await client.query('delete from groups where id = $1', [targetGroupId])
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      client.release()
    }

    await logAdminAction(pool, {
      actorUserId: requesterId,
      // El grupo ya no existe (lo acabamos de borrar): no hay group_id
      // válido para este registro, o violaría la foreign key a groups. El
      // nombre y las cifras quedan en `details`, y el id en `targetId`
      // (texto plano, sin foreign key).
      groupId: null,
      action: 'delete_group',
      targetId: targetGroupId,
      details: { groupName: target.rows[0].name, memberCount: target.rows[0].member_count, matchCount: target.rows[0].match_count },
    })
    res.status(204).end()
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

  // Crea el link del widget, o lo cambia si viene replace (el anterior deja
  // de andar). Sin replace nunca pisa uno que ya exista: si lo creó otro
  // admin mientras tanto, devuelve ese.
  if (action === 'set_widget_key') {
    const updated = await pool.query<{ widget_key: string }>(
      `update groups set widget_key = case when $2 then $1 else coalesce(widget_key, $1) end
       where id = $3 returning widget_key`,
      [generateWidgetKey(), req.body?.replace === true, groupId],
    )
    await logAdminAction(pool, { actorUserId: requesterId, groupId, action: 'set_widget_key' })
    res.status(200).json({ widgetKey: updated.rows[0].widget_key })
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
