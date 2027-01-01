import type { VercelRequest, VercelResponse } from '@vercel/node'
import { assignTitles, type TitleMatch } from './_lib/adnTitles.js'
import { getPool } from './_lib/db.js'
import { INITIAL_ELO, roundElo } from './_lib/elo.js'
import { ensureSchema } from './_lib/ensureSchema.js'
import { getUserGroupId } from './_lib/requireAdmin.js'
import { computeFunFacts, computePodium, computeSeasonSummary, type SeasonEloRow, type SeasonMatchRow } from './_lib/season.js'
import { seasonStarted } from './_lib/seasonStarted.js'
import { seasonStart, seasonYearOf } from './_lib/seasonYear.js'
import { UUID_RE } from './_lib/validation.js'
import { computeStreaks } from './streaks.js'

interface StreakMatchRow {
  winner: 'A' | 'B'
  team_a_player_ids: string[]
  team_b_player_ids: string[]
}

// Separada del handler para poder testearla sin una base de datos. Arma la
// mejor racha histórica de cada jugador a partir de TODOS los partidos del
// período (no solo los de la tabla principal), agrupándolos por jugador una
// sola vez en vez de filtrar la lista completa por cada uno. Es la mejor
// racha, no la vigente: para el ranking interesa comparar el techo de cada
// uno, no quién viene ganando justo ahora (eso ya se ve en su perfil).
export function computeBestStreaks(matchRows: StreakMatchRow[], playerIds: string[]): Map<string, number> {
  const matchesByPlayer = new Map<string, StreakMatchRow[]>()
  for (const m of matchRows) {
    for (const pid of [...m.team_a_player_ids, ...m.team_b_player_ids]) {
      const list = matchesByPlayer.get(pid)
      if (list) list.push(m)
      else matchesByPlayer.set(pid, [m])
    }
  }
  const streaks = new Map<string, number>()
  for (const id of playerIds) {
    streaks.set(id, computeStreaks(matchesByPlayer.get(id) ?? [], id).best)
  }
  return streaks
}

async function closedSeasons(pool: ReturnType<typeof getPool>, groupId: string): Promise<number[]> {
  const result = await pool.query<{ year: number }>(
    `select distinct extract(year from played_at at time zone 'America/Argentina/Buenos_Aires')::int as year
     from matches
     where group_id = $1 and played_at < $2
     order by year desc`,
    [groupId, seasonStart(seasonYearOf(new Date())).toISOString()],
  )
  return result.rows.map((r) => r.year)
}

// Los partidos y el Elo de una temporada de un grupo, del más viejo al más nuevo.
async function loadSeason(pool: ReturnType<typeof getPool>, groupId: string, year: number) {
  const start = seasonStart(year).toISOString()
  const end = seasonStart(year + 1).toISOString()

  const matchesResult = await pool.query<{
    id: string
    team_a_player_ids: string[]
    team_b_player_ids: string[]
    team_a_player_names: string[]
    team_b_player_names: string[]
    winner: 'A' | 'B'
    score_a: number
    score_b: number
    pica_pica_rounds: SeasonMatchRow['picaPicaRounds']
    played_at: string
    duration_seconds: number | null
  }>(
    `select id, team_a_player_ids, team_b_player_ids, team_a_player_names, team_b_player_names,
            winner, score_a, score_b, pica_pica_rounds, played_at, duration_seconds
     from matches
     where group_id = $1 and played_at >= $2 and played_at < $3
     order by played_at asc, id asc`,
    [groupId, start, end],
  )
  const eloRowsResult = await pool.query<{
    match_id: string
    user_id: string
    elo_before: number
    elo_team_delta: number
    elo_pica_delta: number
    elo_after: number
  }>(
    `select me.match_id, me.user_id, me.elo_before, me.elo_team_delta, me.elo_pica_delta, me.elo_after
     from match_elo me
     join matches m on m.id = me.match_id
     where m.group_id = $1 and m.played_at >= $2 and m.played_at < $3`,
    [groupId, start, end],
  )
  const matches: SeasonMatchRow[] = matchesResult.rows.map((m) => ({
    id: m.id,
    teamAPlayerIds: m.team_a_player_ids,
    teamBPlayerIds: m.team_b_player_ids,
    teamAPlayerNames: m.team_a_player_names,
    teamBPlayerNames: m.team_b_player_names,
    winner: m.winner,
    scoreA: m.score_a,
    scoreB: m.score_b,
    picaPicaRounds: m.pica_pica_rounds,
    // pg devuelve las columnas timestamptz como Date, no como string: hay
    // que normalizarlas acá porque computeSeasonSummary compara playedAt
    // con localeCompare (espera string).
    playedAt: new Date(m.played_at).toISOString(),
    durationSeconds: m.duration_seconds,
  }))
  const eloRows: SeasonEloRow[] = eloRowsResult.rows.map((r) => ({
    matchId: r.match_id,
    userId: r.user_id,
    eloBefore: r.elo_before,
    eloTeamDelta: r.elo_team_delta,
    eloPicaDelta: r.elo_pica_delta,
    eloAfter: r.elo_after,
  }))
  return { start, end, matches, eloRows }
}

async function loadPodiums(pool: ReturnType<typeof getPool>, groupId: string) {
  const [years, users] = await Promise.all([
    closedSeasons(pool, groupId),
    pool.query<{ id: string; name: string }>('select id, name from users where group_id = $1', [groupId]),
  ])
  return Promise.all(
    years.map(async (year) => {
      const { matches, eloRows } = await loadSeason(pool, groupId, year)
      return { year, ...computePodium(computeSeasonSummary(matches, eloRows, users.rows).standings) }
    }),
  )
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  await ensureSchema()
  const pool = getPool()

  // Todo el endpoint queda filtrado por el grupo del usuario que consulta:
  // sin userId no hay forma de saber qué grupo mostrar.
  const userId = typeof req.query.userId === 'string' ? req.query.userId : ''
  const groupId = await getUserGroupId(pool, userId)
  if (!groupId) {
    res.status(400).json({ error: 'Falta userId' })
    return
  }

  // ?seasons=1: años YA CERRADOS (el actual todavía puede cambiar hasta el
  // 31 de diciembre, así que mostrarlo como si fuera un resumen final no
  // tiene sentido: recién aparece acá al año siguiente). Para el selector
  // de Temporadas (lista aparte en vez de un endpoint nuevo por el tope de
  // 12 funciones serverless de Vercel Hobby).
  if (req.query.seasons === '1') {
    res.status(200).json(await closedSeasons(pool, groupId))
    return
  }

  // ?podiums=1: los tres primeros de cada temporada cerrada, para el perfil.
  if (req.query.podiums === '1') {
    res.status(200).json(await loadPodiums(pool, groupId))
    return
  }

  // ?titles=1: el título del ADN de cada uno. Se reparten entre todo el grupo,
  // así que no se pueden calcular en el celular con los partidos de uno solo.
  if (req.query.titles === '1') {
    const [matches, elo, podiums] = await Promise.all([
      pool.query<Omit<TitleMatch, 'elo'> & { id: string }>(
        `select id, team_a_player_ids, team_b_player_ids, team_a_player_names, team_b_player_names, winner,
                score_a, score_b, pica_pica_rounds, score_events, played_at, duration_seconds
         from matches where group_id = $1
         order by played_at asc, id asc`,
        [groupId],
      ),
      pool.query<{ match_id: string; user_id: string; elo_before: number }>(
        `select me.match_id, me.user_id, me.elo_before
         from match_elo me join matches m on m.id = me.match_id
         where m.group_id = $1`,
        [groupId],
      ),
      loadPodiums(pool, groupId),
    ])
    const eloByMatch = new Map<string, TitleMatch['elo']>()
    for (const { match_id, user_id, elo_before } of elo.rows) {
      const row = { user_id, elo_before: roundElo(elo_before) }
      const list = eloByMatch.get(match_id)
      if (list) list.push(row)
      else eloByMatch.set(match_id, [row])
    }
    const rows = matches.rows.map((m) => ({ ...m, played_at: new Date(m.played_at).toISOString(), elo: eloByMatch.get(m.id) ?? [] }))
    const firsts = podiums.filter((p) => p.of > 1).map((p) => ({ year: p.year, userId: p.top[0].userId }))
    res.status(200).json(assignTitles(rows, firsts))
    return
  }

  // ?season=<año>: el resumen completo de esa temporada (reseteo anual del
  // Elo, ver api/_lib/eloRecompute.ts). userId además agrega "mi evolución"
  // para ese jugador en particular.
  const seasonParam = typeof req.query.season === 'string' ? req.query.season : ''
  if (/^\d{4}$/.test(seasonParam)) {
    const year = Number(seasonParam)
    const seasonUserId = UUID_RE.test(userId) ? userId : undefined
    const { start, end, matches, eloRows } = await loadSeason(pool, groupId, year)
    const usersResult = await pool.query<{ id: string; name: string }>('select id, name from users where group_id = $1', [
      groupId,
    ])

    const summary = computeSeasonSummary(matches, eloRows, usersResult.rows, seasonUserId)
    // Los datos curiosos (pantalla aparte) salen de los mismos partidos ya
    // traídos acá: ni una consulta nueva a la base, ni un endpoint nuevo
    // (Vercel Hobby limita a 12 funciones serverless — ver el comentario de
    // arriba sobre api/matches.ts/api/streaks.ts).
    const funFacts = computeFunFacts(matches, eloRows, usersResult.rows)
    const now = new Date()
    res.status(200).json({
      year,
      startedAt: start,
      endedAt: end,
      // Cerrada si ya pasó el 1° de enero siguiente: desde ahí el Elo en
      // vivo (users.elo_rating) ya es de la temporada nueva y esta queda
      // fija para siempre.
      closed: now >= new Date(end),
      ...summary,
      funFacts,
    })
    return
  }

  // ?since=<ISO date> deja pedir el ranking de una ventana de tiempo (por
  // ejemplo "este año", "este mes") en vez de todo el historial acumulado.
  const sinceParam = typeof req.query.since === 'string' ? req.query.since : ''
  const since = sinceParam && !Number.isNaN(Date.parse(sinceParam)) ? sinceParam : null

  // Los jugadores de cada partido viven en dos columnas de arrays (team_a/team_b),
  // no en filas propias: el unnest + union all las aplana en una fila por
  // jugador-partido antes de poder agrupar por jugador. Solo entran los que
  // jugaron al menos un partido (join, no left join).
  const result = await pool.query(
    `
    select u.id, u.name, u.elo_rating, u.tier, u.previous_tier, x.played, x.won
    from users u
    join (
      select player_id, count(*)::int as played, sum(won)::int as won
      from (
        select unnest(team_a_player_ids) as player_id, (winner = 'A')::int as won
        from matches where group_id = $1 and ($2::timestamptz is null or played_at >= $2)
        union all
        select unnest(team_b_player_ids) as player_id, (winner = 'B')::int as won
        from matches where group_id = $1 and ($2::timestamptz is null or played_at >= $2)
      ) t
      group by player_id
    ) x on x.player_id = u.id
    where u.group_id = $1
    order by (x.won::float / x.played) desc, x.played desc, u.name asc
  `,
    [groupId, since],
  )

  // Para la racha actual hace falta el orden cronológico de los partidos de
  // cada jugador, algo que el agregado de arriba no da: traemos el detalle
  // del período una sola vez y la calculamos acá (reusa la misma lógica que
  // ya usa el perfil de cada jugador).
  const matchRowsResult = await pool.query<StreakMatchRow>(
    `select winner, team_a_player_ids, team_b_player_ids
     from matches
     where group_id = $1 and ($2::timestamptz is null or played_at >= $2)
     order by played_at asc`,
    [groupId, since],
  )
  const streaks = computeBestStreaks(
    matchRowsResult.rows,
    result.rows.map((r) => r.id),
  )

  const started = await seasonStarted(pool, groupId)
  res.status(200).json(
    result.rows.map(({ tier: savedTier, previous_tier, ...r }) => {
      const tier = started ? savedTier : null
      return {
        ...r,
        elo_rating: started ? roundElo(r.elo_rating) : INITIAL_ELO,
        streak: streaks.get(r.id) ?? 0,
        // El tier relativo ya viene calculado y guardado (ver api/_lib/tier.ts
        // y api/_lib/eloRecompute.ts): es relativo a todo el grupo, no se
        // puede derivar acá fila por fila. null es "En calibración".
        eloTier: tier,
        previousTier: started ? previous_tier : null,
        calibrating: tier === null,
      }
    }),
  )
}
