import type { Pool } from 'pg'
import { recomputeEloHistory, type EloMatchInput, type EloRound } from './elo.js'

interface MatchRow {
  id: string
  team_a_player_ids: string[]
  team_b_player_ids: string[]
  winner: 'A' | 'B'
  pica_pica_rounds: EloRound[]
  played_at: string
}

export interface EloRecomputeSummary {
  matchesProcessed: number
  playersUpdated: number
  top: { userId: string; name: string; rating: number }[]
  bottom: { userId: string; name: string; rating: number }[]
}

// Recalcula el Elo de la TEMPORADA ACTUAL (este año calendario) desde cero
// y reemplaza lo que había guardado de esos partidos. No se puede
// actualizar de forma incremental: played_at lo pone el servidor al
// insertar, y la cola de sincronización offline puede subir un partido
// viejo después de uno más nuevo, así que solo recorriendo todos los
// partidos del año en orden cronológico el antes/después de cada fila
// queda bien.
//
// Temporadas: cada 1° de enero arranca de cero (reseteo duro) porque acá
// mismo se filtra por el año en curso — ni bien cambia el año, esta misma
// consulta deja de incluir los partidos del año anterior sin que haga
// falta ningún proceso aparte. Los match_elo de temporadas ya cerradas NO
// se tocan (ni se borran ni se recalculan): quedan de archivo para el
// resumen de esa temporada en api/_lib/season.ts.
export async function recomputeElo(pool: Pool): Promise<EloRecomputeSummary> {
  const matchesResult = await pool.query<MatchRow>(
    `select id, team_a_player_ids, team_b_player_ids, winner, pica_pica_rounds, played_at
     from matches
     where played_at >= date_trunc('year', now())
     order by played_at asc, id asc`,
  )

  const inputs: EloMatchInput[] = matchesResult.rows.map((m) => ({
    id: m.id,
    teamAPlayerIds: m.team_a_player_ids,
    teamBPlayerIds: m.team_b_player_ids,
    winner: m.winner,
    picaPicaRounds: m.pica_pica_rounds,
  }))

  const { ratings, rows } = recomputeEloHistory(inputs)

  const client = await pool.connect()
  try {
    await client.query('begin')
    // Solo se resetea a 1000 quien jugó o no esta temporada: a alguien con
    // Elo de una temporada vieja que todavía no jugó nada este año también
    // le corresponde arrancar de nuevo.
    await client.query('update users set elo_rating = 1000')
    await client.query(
      `delete from match_elo
       where match_id in (select id from matches where played_at >= date_trunc('year', now()))`,
    )

    for (const [userId, rating] of ratings) {
      await client.query('update users set elo_rating = $1 where id = $2', [rating, userId])
    }

    for (const row of rows) {
      await client.query(
        `insert into match_elo (match_id, user_id, elo_before, elo_team_delta, elo_pica_delta, elo_after)
         values ($1, $2, $3, $4, $5, $6)`,
        [row.matchId, row.userId, row.eloBefore, row.eloTeamDelta, row.eloPicaDelta, row.eloAfter],
      )
    }

    await client.query('commit')
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }

  const usersResult = await pool.query<{ id: string; name: string; elo_rating: number }>(
    'select id, name, elo_rating from users order by elo_rating desc',
  )
  // Solo quienes de verdad jugaron al menos un partido: el resto quedó en
  // 1000 por default y no dice nada sobre su nivel.
  const ranked = usersResult.rows.filter((u) => ratings.has(u.id))

  return {
    matchesProcessed: inputs.length,
    playersUpdated: ratings.size,
    top: ranked.slice(0, 5).map((u) => ({ userId: u.id, name: u.name, rating: u.elo_rating })),
    bottom: ranked.slice(-5).reverse().map((u) => ({ userId: u.id, name: u.name, rating: u.elo_rating })),
  }
}
