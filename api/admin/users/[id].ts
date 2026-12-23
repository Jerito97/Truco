import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getPool } from '../../_lib/db.js'
import { ensureSchema } from '../../_lib/ensureSchema.js'
import { recomputeElo } from '../../_lib/eloRecompute.js'
import { seasonYearOf } from '../../_lib/seasonYear.js'
import { requireGroupAdmin } from '../../_lib/requireAdmin.js'
import { UUID_RE } from '../../_lib/validation.js'
import { logAdminAction } from '../../_lib/auditLog.js'

interface Duel {
  aId?: string
  bId?: string
  aName: string
  bName: string
  scoreA: number
  scoreB: number
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  await ensureSchema()
  const pool = getPool()

  const id = typeof req.query.id === 'string' ? req.query.id : ''
  if (!UUID_RE.test(id)) {
    res.status(400).json({ error: 'Usuario inválido' })
    return
  }

  if (req.method === 'PATCH') {
    const requesterId = req.body?.requesterId
    const groupId = await requireGroupAdmin(pool, requesterId)
    if (!groupId) {
      res.status(403).json({ error: 'No autorizado' })
      return
    }

    const hasName = req.body?.name !== undefined
    const hasIsAdmin = req.body?.isAdmin !== undefined
    if (!hasName && !hasIsAdmin) {
      res.status(400).json({ error: 'Nada para actualizar' })
      return
    }

    let name: string | null = null
    if (hasName) {
      name = typeof req.body.name === 'string' ? req.body.name.trim() : ''
      if (!name || name.length > 40) {
        res.status(400).json({ error: 'Nombre inválido' })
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
    }

    let isAdminField: boolean | null = null
    if (hasIsAdmin) {
      if (typeof req.body.isAdmin !== 'boolean') {
        res.status(400).json({ error: 'isAdmin inválido' })
        return
      }
      isAdminField = req.body.isAdmin
    }

    const before = await pool.query('select name, is_admin from users where id = $1 and group_id = $2', [id, groupId])
    if (before.rows.length === 0) {
      res.status(404).json({ error: 'Usuario no encontrado' })
      return
    }

    const updated = await pool.query(
      `update users set
         name = coalesce($1, name),
         is_admin = coalesce($2, is_admin)
       where id = $3 and group_id = $4
       returning id, name, created_at, is_admin`,
      [name, isAdminField, id, groupId],
    )

    // is_admin en users es solo un espejo para la pantalla de admin: la
    // autorización real de acá en más vive en group_members.role (ver
    // requireAdmin.ts), así que hay que mantenerlos sincronizados.
    if (hasIsAdmin) {
      await pool.query("update group_members set role = $1 where group_id = $2 and user_id = $3", [
        isAdminField ? 'admin' : 'miembro',
        groupId,
        id,
      ])
    }

    if (hasName) {
      await logAdminAction(pool, {
        actorUserId: requesterId,
        groupId,
        action: 'rename_user',
        targetId: id,
        details: { oldName: before.rows[0].name, newName: name },
      })
    }
    if (hasIsAdmin) {
      await logAdminAction(pool, {
        actorUserId: requesterId,
        groupId,
        action: 'set_admin',
        targetId: id,
        details: { name: updated.rows[0].name, isAdmin: isAdminField },
      })
    }

    res.status(200).json(updated.rows[0])
    return
  }

  if (req.method === 'DELETE') {
    const requesterId = typeof req.query.requesterId === 'string' ? req.query.requesterId : ''
    const groupId = await requireGroupAdmin(pool, requesterId)
    if (!groupId) {
      res.status(403).json({ error: 'No autorizado' })
      return
    }
    const deleted = await pool.query('delete from users where id = $1 and group_id = $2 returning name', [id, groupId])
    if (deleted.rows.length > 0) {
      await logAdminAction(pool, {
        actorUserId: requesterId,
        groupId,
        action: 'delete_user',
        targetId: id,
        details: { name: deleted.rows[0].name },
      })
    }
    res.status(204).end()
    return
  }

  if (req.method === 'POST') {
    // Fusionar: todos los partidos de `id` (fromUserId) pasan a intoUserId, y se borra `id`.
    const requesterId = req.body?.requesterId
    const groupId = await requireGroupAdmin(pool, requesterId)
    if (!groupId) {
      res.status(403).json({ error: 'No autorizado' })
      return
    }

    const fromUserId = id
    const intoUserId = req.body?.intoUserId
    if (typeof intoUserId !== 'string' || !UUID_RE.test(intoUserId) || intoUserId === fromUserId) {
      res.status(400).json({ error: 'Elegí dos usuarios distintos' })
      return
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')

      const usersResult = await client.query('select id, name from users where id = any($1::uuid[]) and group_id = $2', [
        [fromUserId, intoUserId],
        groupId,
      ])
      const fromUser = usersResult.rows.find((u) => u.id === fromUserId)
      const intoUser = usersResult.rows.find((u) => u.id === intoUserId)
      if (!fromUser || !intoUser) {
        await client.query('ROLLBACK')
        res.status(404).json({ error: 'Usuario no encontrado' })
        return
      }

      const matchesResult = await client.query(
        `select id, team_a_player_ids, team_a_player_names, team_b_player_ids, team_b_player_names, pica_pica_rounds, played_at
         from matches
         where $1 = any(team_a_player_ids) or $1 = any(team_b_player_ids)`,
        [fromUserId],
      )

      // Fusionar está pensado para dos cuentas duplicadas de LA MISMA
      // persona, que nunca pudieron haber jugado entre sí. Si alguna vez
      // compartieron un partido (de cualquier lado), fusionarlos de todos
      // modos dejaría ese partido con el mismo id de los dos lados (o
      // repetido en el mismo equipo) — un registro sin sentido que además no
      // se puede deshacer.
      const playedTogether = matchesResult.rows.some(
        (m) => m.team_a_player_ids.includes(intoUserId) || m.team_b_player_ids.includes(intoUserId),
      )
      if (playedTogether) {
        await client.query('ROLLBACK')
        res.status(409).json({ error: 'Estos dos usuarios ya jugaron algún partido juntos: no se pueden fusionar' })
        return
      }

      for (const m of matchesResult.rows) {
        const teamAPlayerIds: string[] = [...m.team_a_player_ids]
        const teamAPlayerNames: string[] = [...m.team_a_player_names]
        const teamBPlayerIds: string[] = [...m.team_b_player_ids]
        const teamBPlayerNames: string[] = [...m.team_b_player_names]

        // El índice en el que estaba fromUserId en ESTE partido es también el
        // índice de su duelo de pica-pica (las rondas se arman en el mismo
        // orden que team_a/b_player_ids al empezar el partido, y ese orden
        // nunca cambia después): no hace falta emparejar por nombre.
        const aIdx = teamAPlayerIds.indexOf(fromUserId)
        const bIdx = teamBPlayerIds.indexOf(fromUserId)
        if (aIdx !== -1) {
          teamAPlayerIds[aIdx] = intoUserId
          teamAPlayerNames[aIdx] = intoUser.name
        }
        if (bIdx !== -1) {
          teamBPlayerIds[bIdx] = intoUserId
          teamBPlayerNames[bIdx] = intoUser.name
        }

        const picaPicaRounds: { duels: Duel[] }[] = (m.pica_pica_rounds ?? []).map(
          (round: { duels: Duel[] }) => ({
            duels: round.duels.map((d, i) => {
              const duel = { ...d }
              if (i === aIdx) {
                duel.aId = intoUserId
                duel.aName = intoUser.name
              }
              if (i === bIdx) {
                duel.bId = intoUserId
                duel.bName = intoUser.name
              }
              return duel
            }),
          }),
        )

        await client.query(
          `update matches
           set team_a_player_ids = $1, team_a_player_names = $2,
               team_b_player_ids = $3, team_b_player_names = $4,
               pica_pica_rounds = $5::jsonb
           where id = $6`,
          [teamAPlayerIds, teamAPlayerNames, teamBPlayerIds, teamBPlayerNames, JSON.stringify(picaPicaRounds), m.id],
        )
      }

      // Años que tiene que recalcular esta fusión: cualquier temporada
      // (cerrada o no) donde fromUserId jugó. No alcanza con recalcular la
      // actual: fusionar junta el historial de dos cuentas en una sola
      // (antes eran dos jugadores con su propio Elo por separado), así que
      // el Elo de CADA partido de esos años cambia, no solo a quién
      // pertenece — un simple update de user_id en match_elo dejaría los
      // números viejos, ya calculados como si siguieran siendo dos personas
      // distintas.
      const affectedYears = [
        ...new Set(matchesResult.rows.map((m: { played_at: string }) => seasonYearOf(m.played_at))),
      ]

      await client.query('delete from users where id = $1', [fromUserId])
      await client.query('COMMIT')

      try {
        for (const year of affectedYears) {
          await recomputeElo(pool, groupId, year)
        }
      } catch (err) {
        console.error('No se pudo recalcular el Elo después de fusionar usuarios', err)
      }

      await logAdminAction(pool, {
        actorUserId: requesterId,
        groupId,
        action: 'merge_users',
        targetId: fromUserId,
        details: { fromName: fromUser.name, intoName: intoUser.name, mergedMatches: matchesResult.rowCount },
      })

      res.status(200).json({ mergedMatches: matchesResult.rowCount, into: intoUser.name })
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      client.release()
    }
    return
  }

  res.status(405).json({ error: 'Method not allowed' })
}
