import type { Pool } from 'pg'
import { recomputeEloHistory, rulesetForYear, type EloMatchInput, type EloMatchPlayerRow, type EloRound } from './elo.js'
import { seasonStart, seasonYearOf } from './seasonYear.js'
import { computeTiers, type TierPlayerInput } from './tier.js'

interface MatchRow {
  id: string
  team_a_player_ids: string[]
  team_b_player_ids: string[]
  winner: 'A' | 'B'
  score_a: number
  score_b: number
  pica_pica_rounds: EloRound[]
  played_at: string
}

// Cuántos partidos ganó cada jugador en el período recalculado (hace falta
// para el tier: ver api/_lib/tier.ts).
function countMatchesWon(matches: MatchRow[]): Map<string, number> {
  const won = new Map<string, number>()
  for (const m of matches) {
    const winners = m.winner === 'A' ? m.team_a_player_ids : m.team_b_player_ids
    for (const id of winners) won.set(id, (won.get(id) ?? 0) + 1)
  }
  return won
}

// Pico de Elo (el valor más alto que tocó en el período) y la fecha en que
// llegó a su Elo ACTUAL: como rows viene en orden cronológico, la última
// fila de cada jugador es, por construcción, la que dejó su rating final —
// no hace falta comparar valores para encontrarla.
function computePeakAndReachedAt(
  rows: EloMatchPlayerRow[],
  matchesById: Map<string, MatchRow>,
): { peak: Map<string, number>; reachedAt: Map<string, string> } {
  const peak = new Map<string, number>()
  const lastRow = new Map<string, EloMatchPlayerRow>()
  for (const row of rows) {
    const currentPeak = peak.get(row.userId) ?? -Infinity
    if (row.eloAfter > currentPeak) peak.set(row.userId, row.eloAfter)
    lastRow.set(row.userId, row)
  }
  const reachedAt = new Map<string, string>()
  for (const [userId, row] of lastRow) {
    const match = matchesById.get(row.matchId)
    if (match) reachedAt.set(userId, new Date(match.played_at).toISOString())
  }
  return { peak, reachedAt }
}

export interface EloRecomputeSummary {
  matchesProcessed: number
  playersUpdated: number
  top: { userId: string; name: string; rating: number }[]
  bottom: { userId: string; name: string; rating: number }[]
}

// Recalcula el Elo de UNA temporada (un año calendario) de UN grupo desde
// cero y reemplaza lo que había guardado de esos partidos. No se puede
// actualizar de forma incremental: la cola de sincronización offline puede
// subir un partido viejo (con la fecha en que se jugó, ver
// api/matches.ts) después de uno más nuevo, así que solo recorriendo todos los
// partidos del año en orden cronológico el antes/después de cada fila
// queda bien.
//
// Temporadas: cada 1° de enero arranca de cero (reseteo duro). Sin año
// (el caso normal: un partido nuevo, o el botón de recálculo del admin) se
// recalcula la temporada ACTUAL, que es también la única que toca
// users.elo_rating (el Elo "en vivo" siempre es el de este año). Un año
// pasado se recalcula aparte — ver abajo quién lo llama y por qué — sin
// tocar el Elo en vivo de nadie, porque esa temporada ya cerró: ahí lo
// único que se corrige es su archivo en match_elo.
//
// Cada grupo tiene su propio Elo/tier, totalmente aparte del resto: por
// eso TODO acá adentro queda filtrado por groupId, incluido el "reseteo a
// 1000" (si no, un recálculo de un grupo reiniciaría el Elo en vivo de
// gente de otros grupos que ni jugó nada este año en este grupo).
export async function recomputeElo(pool: Pool, groupId: string, year?: number): Promise<EloRecomputeSummary> {
  const currentYear = seasonYearOf(new Date())
  const targetYear = year ?? currentYear
  const isCurrentSeason = targetYear === currentYear
  const start = seasonStart(targetYear).toISOString()
  const end = seasonStart(targetYear + 1).toISOString()

  const matchesResult = await pool.query<MatchRow>(
    `select id, team_a_player_ids, team_b_player_ids, winner, score_a, score_b, pica_pica_rounds, played_at
     from matches
     where group_id = $1 and played_at >= $2 and played_at < $3
     order by played_at asc, id asc`,
    [groupId, start, end],
  )

  const inputs: EloMatchInput[] = matchesResult.rows.map((m) => ({
    id: m.id,
    teamAPlayerIds: m.team_a_player_ids,
    teamBPlayerIds: m.team_b_player_ids,
    winner: m.winner,
    scoreA: m.score_a,
    scoreB: m.score_b,
    picaPicaRounds: m.pica_pica_rounds,
  }))

  // Cada temporada (año calendario) usa el ruleset vigente para ESE año,
  // sin importar cuándo se corre el recálculo: así un recálculo de un año
  // pasado nunca queda con las reglas de hoy (ver rulesetForYear en elo.ts).
  const ruleset = rulesetForYear(targetYear)
  const { ratings, gamesPlayed, rows } = recomputeEloHistory(inputs, ruleset)

  const client = await pool.connect()
  try {
    await client.query('begin')

    if (isCurrentSeason) {
      // Solo se resetea a 1000 quien jugó o no esta temporada: a alguien con
      // Elo de una temporada vieja que todavía no jugó nada este año también
      // le corresponde arrancar de nuevo. Acotado a este grupo: el Elo en
      // vivo de los demás grupos no tiene nada que ver con este recálculo.
      await client.query('update users set elo_rating = 1000 where group_id = $1', [groupId])
      for (const [userId, rating] of ratings) {
        await client.query('update users set elo_rating = $1 where id = $2', [rating, userId])
      }

      // --- Tier (ver api/_lib/tier.ts): relativo a TODO el grupo (no a
      // todos los usuarios de todos los grupos), así que hace falta
      // recalcularlo con los datos de todos los de ESTE grupo.
      const matchesById = new Map(matchesResult.rows.map((m) => [m.id, m]))
      const wonByPlayer = countMatchesWon(matchesResult.rows)
      const { peak, reachedAt } = computePeakAndReachedAt(rows, matchesById)

      const allUsers = await client.query<{ id: string; tier: number | null }>(
        'select id, tier from users where group_id = $1',
        [groupId],
      )
      const previousTierByUser = new Map(allUsers.rows.map((u) => [u.id, u.tier]))

      const tierInputs: TierPlayerInput[] = allUsers.rows.map((u) => ({
        userId: u.id,
        elo: ratings.get(u.id) ?? 1000,
        peakElo: peak.get(u.id) ?? 1000,
        matchesWon: wonByPlayer.get(u.id) ?? 0,
        matchesPlayed: gamesPlayed.get(u.id) ?? 0,
        eloReachedAt: reachedAt.get(u.id) ?? '',
      }))
      const tierResults = computeTiers(tierInputs)

      for (const input of tierInputs) {
        const result = tierResults.find((r) => r.userId === input.userId)
        await client.query(
          `update users
           set peak_elo = $1, matches_won = $2, matches_played = $3, elo_reached_at = $4,
               previous_tier = $5, tier = $6
           where id = $7`,
          [
            input.peakElo,
            input.matchesWon,
            input.matchesPlayed,
            input.eloReachedAt || null,
            previousTierByUser.get(input.userId) ?? null,
            result?.tier ?? null,
            input.userId,
          ],
        )
      }
    }

    await client.query(
      'delete from match_elo where match_id = any($1::uuid[])',
      [matchesResult.rows.map((m) => m.id)],
    )
    // Todas las filas en una sola consulta: son 6 por partido de 3 contra 3, y
    // de a una guardar un partido se iba haciendo más lento con cada partido
    // que se sumaba a la temporada.
    await client.query(
      `insert into match_elo (match_id, user_id, elo_before, elo_team_delta, elo_pica_delta, elo_after, group_id)
       select t.*, $7::uuid
       from unnest($1::uuid[], $2::uuid[], $3::float8[], $4::float8[], $5::float8[], $6::float8[]) as t`,
      [
        rows.map((r) => r.matchId),
        rows.map((r) => r.userId),
        rows.map((r) => r.eloBefore),
        rows.map((r) => r.eloTeamDelta),
        rows.map((r) => r.eloPicaDelta),
        rows.map((r) => r.eloAfter),
        groupId,
      ],
    )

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
  const namesResult = await pool.query<{ id: string; name: string }>('select id, name from users where group_id = $1', [
    groupId,
  ])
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
