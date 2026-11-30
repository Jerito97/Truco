import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getPool } from '../../_lib/db.js'
import { ensureSchema } from '../../_lib/ensureSchema.js'
import { recomputeElo } from '../../_lib/eloRecompute.js'
import { isAdmin } from '../../_lib/requireAdmin.js'
import { UUID_RE } from '../../_lib/validation.js'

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
    if (!(await isAdmin(pool, requesterId))) {
      res.status(403).json({ error: 'No autorizado' })
      return
    }

    const { teamAName, teamBName, scoreA, scoreB, winner } = req.body ?? {}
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

    const updated = await pool.query(
      `update matches
       set team_a_name = $1, team_b_name = $2, score_a = $3, score_b = $4, winner = $5
       where id = $6
       returning *`,
      [teamAName.trim(), teamBName.trim(), scoreA, scoreB, winner, id],
    )
    if (updated.rows.length === 0) {
      res.status(404).json({ error: 'Partido no encontrado' })
      return
    }

    // Cambiar el resultado de un partido corre el Elo de todos los partidos
    // posteriores DE ESA MISMA TEMPORADA, así que hay que recalcularla
    // entera de nuevo (ver api/_lib/eloRecompute.ts), no solo este partido.
    // Puede ser una temporada ya cerrada (se corrige su archivo, sin tocar
    // el Elo en vivo de nadie) si el partido editado es viejo.
    try {
      await recomputeElo(pool, new Date(updated.rows[0].played_at).getUTCFullYear())
    } catch (err) {
      console.error('No se pudo recalcular el Elo después de editar el partido', err)
    }

    res.status(200).json(updated.rows[0])
    return
  }

  if (req.method === 'DELETE') {
    const requesterId = typeof req.query.requesterId === 'string' ? req.query.requesterId : ''
    if (!(await isAdmin(pool, requesterId))) {
      res.status(403).json({ error: 'No autorizado' })
      return
    }
    const deleted = await pool.query('delete from matches where id = $1 returning played_at', [id])

    // match_elo ya perdió sus filas de este partido por el "on delete
    // cascade", pero el Elo de los partidos posteriores de esa misma
    // temporada sigue roto hasta que se recalcula entera de nuevo (puede
    // ser una ya cerrada, si el partido borrado era viejo).
    if (deleted.rows.length > 0) {
      try {
        await recomputeElo(pool, new Date(deleted.rows[0].played_at).getUTCFullYear())
      } catch (err) {
        console.error('No se pudo recalcular el Elo después de borrar el partido', err)
      }
    }

    res.status(204).end()
    return
  }

  res.status(405).json({ error: 'Method not allowed' })
}
