import type { Pool } from 'pg'
import { seasonStart, seasonYearOf } from './seasonYear.js'

// El Elo y el tier guardados en users se recalculan al guardar un partido, así
// que entre el 1° de enero y el primer partido del año siguen siendo los de la
// temporada que ya cerró. Mientras esto dé false, lo que corresponde mostrar
// es el arranque: todos en 1000 y en calibración.
export async function seasonStarted(pool: Pool, groupId: string): Promise<boolean> {
  const result = await pool.query('select 1 from matches where group_id = $1 and played_at >= $2 limit 1', [
    groupId,
    seasonStart(seasonYearOf(new Date())).toISOString(),
  ])
  return result.rows.length > 0
}
