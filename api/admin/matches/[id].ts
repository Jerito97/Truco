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

// Solo remapea el/los duelo(s) de pica-pica cuyo jugador cambió en ESTE
// edit (comparando posición a posición contra el array viejo) — si un
// admin corrige un solo jugador mal cargado, el resto de las parejas de
// pica-pica quedan intactas.
function remapPicaPicaRounds(
  rounds: { duels: Duel[] }[],
  oldAIds: string[],
  newAIds: string[],
  newANames: string[],
  oldBIds: string[],
  newBIds: string[],
  newBNames: string[],
): { duels: Duel[] }[] {
  return rounds.map((round) => ({
    duels: round.duels.map((d, i) => {
      const duel = { ...d }
      if (newAIds[i] !== undefined && newAIds[i] !== oldAIds[i]) {
        duel.aId = newAIds[i]
        duel.aName = newANames[i]
      }
      if (newBIds[i] !== undefined && newBIds[i] !== oldBIds[i]) {
        duel.bId = newBIds[i]
        duel.bName = newBNames[i]
      }
      return duel
    }),
  }))
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  await ensureSchema()
  const pool = getPool()

  const id = typeof req.query.id === 'string' ? req.query.id : ''
  if (!UUID_RE.test(id)) {
    res.status(400).json({ error: 'Partido inválido' })
    return
  }

  if (req.method === 'PATCH') {
    const requesterId = req.body?.requesterId
    const groupId = await requireGroupAdmin(pool, requesterId)
    if (!groupId) {
      res.status(403).json({ error: 'No autorizado' })
      return
    }

    const {
      teamAName,
      teamBName,
      scoreA,
      scoreB,
      winner,
      teamAPlayerIds,
      teamAPlayerNames,
      teamBPlayerIds,
      teamBPlayerNames,
      picaPicaTotalA,
      picaPicaTotalB,
    } = req.body ?? {}
    const valid =
      typeof teamAName === 'string' &&
      teamAName.trim().length > 0 &&
      typeof teamBName === 'string' &&
      teamBName.trim().length > 0 &&
      typeof scoreA === 'number' &&
      Number.isInteger(scoreA) &&
      scoreA >= 0 &&
      typeof scoreB === 'number' &&
      Number.isInteger(scoreB) &&
      scoreB >= 0 &&
      (winner === 'A' || winner === 'B')

    if (!valid) {
      res.status(400).json({ error: 'Datos de partido inválidos' })
      return
    }
    // No hay empates en este juego (siempre hay un ganador): un marcador
    // 5-3 guardado con "ganó B" dejaría una estadística contradictoria con
    // el marcador que se ve en la pantalla.
    if (scoreA === scoreB || (winner === 'A') !== (scoreA > scoreB)) {
      res.status(400).json({ error: 'El ganador no coincide con el marcador' })
      return
    }

    const existing = await pool.query('select * from matches where id = $1 and group_id = $2', [id, groupId])
    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'Partido no encontrado' })
      return
    }
    const before = existing.rows[0]

    // Corregir qué jugador participó (no solo el nombre del equipo): los
    // 4 campos van siempre juntos, con el mismo tamaño de equipo que ya
    // tenía el partido (no se puede pasar de 2v2 a 3v3 editando).
    const hasPlayerEdits =
      teamAPlayerIds !== undefined ||
      teamAPlayerNames !== undefined ||
      teamBPlayerIds !== undefined ||
      teamBPlayerNames !== undefined
    const teamAIds: string[] | null = hasPlayerEdits ? teamAPlayerIds : null
    const teamANames: string[] | null = hasPlayerEdits ? teamAPlayerNames : null
    const teamBIds: string[] | null = hasPlayerEdits ? teamBPlayerIds : null
    const teamBNames: string[] | null = hasPlayerEdits ? teamBPlayerNames : null
    const playersValid =
      !hasPlayerEdits ||
      (Array.isArray(teamAIds) &&
        teamAIds.length === before.team_a_player_ids.length &&
        teamAIds.every((pid: unknown) => typeof pid === 'string' && UUID_RE.test(pid)) &&
        Array.isArray(teamBIds) &&
        teamBIds.length === before.team_b_player_ids.length &&
        teamBIds.every((pid: unknown) => typeof pid === 'string' && UUID_RE.test(pid)) &&
        Array.isArray(teamANames) &&
        teamANames.length === teamAIds.length &&
        teamANames.every((n: unknown) => typeof n === 'string') &&
        Array.isArray(teamBNames) &&
        teamBNames.length === teamBIds.length &&
        teamBNames.every((n: unknown) => typeof n === 'string') &&
        new Set([...teamAIds, ...teamBIds]).size === teamAIds.length + teamBIds.length)
    if (!playersValid) {
      res.status(400).json({ error: 'Jugadores inválidos' })
      return
    }
    if (hasPlayerEdits) {
      const allIds = [...(teamAIds as string[]), ...(teamBIds as string[])]
      const known = await pool.query('select count(*)::int as count from users where id = any($1::uuid[]) and group_id = $2', [
        allIds,
        groupId,
      ])
      if (known.rows[0].count !== allIds.length) {
        res.status(400).json({ error: 'Hay un jugador desconocido' })
        return
      }
    }

    const picaPicaValid =
      (picaPicaTotalA === undefined && picaPicaTotalB === undefined) ||
      (typeof picaPicaTotalA === 'number' &&
        Number.isInteger(picaPicaTotalA) &&
        picaPicaTotalA >= 0 &&
        typeof picaPicaTotalB === 'number' &&
        Number.isInteger(picaPicaTotalB) &&
        picaPicaTotalB >= 0)
    if (!picaPicaValid) {
      res.status(400).json({ error: 'Puntaje de pica-pica inválido' })
      return
    }

    const picaPicaRoundsJson = hasPlayerEdits
      ? JSON.stringify(
          remapPicaPicaRounds(
            before.pica_pica_rounds ?? [],
            before.team_a_player_ids,
            teamAIds as string[],
            teamANames as string[],
            before.team_b_player_ids,
            teamBIds as string[],
            teamBNames as string[],
          ),
        )
      : null

    const updated = await pool.query(
      `update matches set
         team_a_name = $1, team_b_name = $2, score_a = $3, score_b = $4, winner = $5,
         team_a_player_ids = coalesce($6::uuid[], team_a_player_ids),
         team_a_player_names = coalesce($7::text[], team_a_player_names),
         team_b_player_ids = coalesce($8::uuid[], team_b_player_ids),
         team_b_player_names = coalesce($9::text[], team_b_player_names),
         pica_pica_rounds = coalesce($10::jsonb, pica_pica_rounds),
         pica_pica_total_a = coalesce($11::int, pica_pica_total_a),
         pica_pica_total_b = coalesce($12::int, pica_pica_total_b)
       where id = $13
       returning *`,
      [
        teamAName.trim(),
        teamBName.trim(),
        scoreA,
        scoreB,
        winner,
        teamAIds,
        teamANames,
        teamBIds,
        teamBNames,
        picaPicaRoundsJson,
        picaPicaTotalA ?? null,
        picaPicaTotalB ?? null,
        id,
      ],
    )

    // Cambiar el resultado de un partido (o quién lo jugó) corre el Elo de
    // todos los partidos posteriores DE ESA MISMA TEMPORADA, así que hay que
    // recalcularla entera de nuevo (ver api/_lib/eloRecompute.ts), no solo
    // este partido. Puede ser una temporada ya cerrada (se corrige su
    // archivo, sin tocar el Elo en vivo de nadie) si el partido editado es
    // viejo.
    try {
      await recomputeElo(pool, groupId, seasonYearOf(updated.rows[0].played_at))
    } catch (err) {
      console.error('No se pudo recalcular el Elo después de editar el partido', err)
    }

    await logAdminAction(pool, {
      actorUserId: requesterId,
      groupId,
      action: 'edit_match',
      targetId: id,
      details: {
        before: {
          teamAName: before.team_a_name,
          teamBName: before.team_b_name,
          scoreA: before.score_a,
          scoreB: before.score_b,
          teamAPlayerNames: before.team_a_player_names,
          teamBPlayerNames: before.team_b_player_names,
        },
        after: {
          teamAName: updated.rows[0].team_a_name,
          teamBName: updated.rows[0].team_b_name,
          scoreA: updated.rows[0].score_a,
          scoreB: updated.rows[0].score_b,
          teamAPlayerNames: updated.rows[0].team_a_player_names,
          teamBPlayerNames: updated.rows[0].team_b_player_names,
        },
      },
    })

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
    const deleted = await pool.query(
      'delete from matches where id = $1 and group_id = $2 returning played_at, team_a_name, team_b_name, score_a, score_b',
      [id, groupId],
    )

    // match_elo ya perdió sus filas de este partido por el "on delete
    // cascade", pero el Elo de los partidos posteriores de esa misma
    // temporada sigue roto hasta que se recalcula entera de nuevo (puede
    // ser una ya cerrada, si el partido borrado era viejo).
    if (deleted.rows.length > 0) {
      try {
        await recomputeElo(pool, groupId, seasonYearOf(deleted.rows[0].played_at))
      } catch (err) {
        console.error('No se pudo recalcular el Elo después de borrar el partido', err)
      }
      await logAdminAction(pool, {
        actorUserId: requesterId,
        groupId,
        action: 'delete_match',
        targetId: id,
        details: {
          teamAName: deleted.rows[0].team_a_name,
          teamBName: deleted.rows[0].team_b_name,
          scoreA: deleted.rows[0].score_a,
          scoreB: deleted.rows[0].score_b,
        },
      })
    }

    res.status(204).end()
    return
  }

  res.status(405).json({ error: 'Method not allowed' })
}
