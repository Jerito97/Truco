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

// Recalcula el Elo de UNA temporada (un año calendario) desde cero y
// reemplaza lo que había guardado de esos partidos. No se puede actualizar
// de forma incremental: played_at lo pone el servidor al insertar, y la
// cola de sincronización offline puede subir un partido viejo después de
// uno más nuevo, así que solo recorriendo todos los partidos del año en
// orden cronológico el antes/después de cada fila queda bien.
//
// Temporadas: cada 1° de enero arranca de cero (reseteo duro). Sin año
// (el caso normal: un partido nuevo, o el botón de recálculo del admin) se
// recalcula la temporada ACTUAL, que es también la única que toca
// users.elo_rating (el Elo "en vivo" siempre es el de este año). Un año
// pasado se recalcula aparte — ver abajo quién lo llama y por qué — sin
// tocar el Elo en vivo de nadie, porque esa temporada ya cerró: ahí lo
// único que se corrige es su archivo en match_elo.
export async function recomputeElo(pool: Pool, year?: number): Promise<EloRecomputeSummary> {
  const currentYear = new Date().getUTCFullYear()
  const targetYear = year ?? currentYear
  const isCurrentSeason = targetYear === currentYear
  const start = new Date(Date.UTC(targetYear, 0, 1)).toISOString()
  const end = new Date(Date.UTC(targetYear + 1, 0, 1)).toISOString()

  const matchesResult = await pool.query<MatchRow>(
    `select id, team_a_player_ids, team_b_player_ids, winner, pica_pica_rounds, played_at
     from matches
     where played_at >= $1 and played_at < $2
     order by played_at asc, id asc`,
    [start, end],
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

    if (isCurrentSeason) {
      // Solo se resetea a 1000 quien jugó o no esta temporada: a alguien con
      // Elo de una temporada vieja que todavía no jugó nada este año también
      // le corresponde arrancar de nuevo.
      await client.query('update users set elo_rating = 1000')
      for (const [userId, rating] of ratings) {
        await client.query('update users set elo_rating = $1 where id = $2', [rating, userId])
      }
    }

    await client.query(
      'delete from match_elo where match_id = any($1::uuid[])',
      [matchesResult.rows.map((m) => m.id)],
    )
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

  // El ranking del resumen sale de "ratings" (lo que se acaba de calcular),
  // no de users.elo_rating: para un año pasado esa columna ya es la de la
  // temporada actual, no tendría nada que ver con el año que se recalculó.
  const namesResult = await pool.query<{ id: string; name: string }>('select id, name from users')
  const nameOf = new Map(namesResult.rows.map((u) => [u.id, u.name]))
  const ranked = [...ratings.entries()]
    .map(([userId, rating]) => ({ userId, name: nameOf.get(userId) ?? '???', rating }))
    .sort((a, b) => b.rating - a.rating)

  return {
    matchesProcessed: inputs.length,
    playersUpdated: ratings.size,
    top: ranked.slice(0, 5),
    bottom: ranked.slice(-5).reverse(),
  }
}
