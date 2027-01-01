import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getPool } from '../_lib/db.js'
import { ensureSchema } from '../_lib/ensureSchema.js'
import { UUID_RE } from '../_lib/validation.js'
import { INITIAL_ELO, roundElo } from '../_lib/elo.js'
import { getUserGroupId } from '../_lib/requireAdmin.js'
import { seasonStarted } from '../_lib/seasonStarted.js'

// El tier relativo ya viene calculado y guardado en cada usuario (ver
// api/_lib/tier.ts y api/_lib/eloRecompute.ts): es relativo a todo el
// grupo, así que no se puede derivar fila por fila a partir de elo_rating
// solo. null es "En calibración".
function attachTiers(
  users: { id: string; name: string; elo_rating: number; tier: number | null; previous_tier: number | null }[],
  started: boolean,
) {
  return users.map(({ tier, previous_tier, ...u }) => ({
    ...u,
    elo_rating: started ? roundElo(u.elo_rating) : INITIAL_ELO,
    tier: started ? tier : null,
    previousTier: started ? previous_tier : null,
    calibrating: !started || tier === null,
  }))
}

// Escapa % y _ (comodines de LIKE) y la barra invertida (nuestro propio
// carácter de escape) para que el texto buscado se compare literal.
function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, '\\$&')
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  await ensureSchema()
  const pool = getPool()

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  const excludeParam = typeof req.query.exclude === 'string' ? req.query.exclude : ''
  const excludeIds = excludeParam.split(',').filter((id) => UUID_RE.test(id))
  const requesterId = typeof req.query.userId === 'string' ? req.query.userId : ''
  const groupId = await getUserGroupId(pool, requesterId)
  if (!groupId) {
    res.status(400).json({ error: 'Falta userId' })
    return
  }

  // El exclude se aplica en la consulta (no filtrando la respuesta en JS
  // después), para que el LIMIT 15 no se gaste en filas que van a terminar
  // descartadas y la búsqueda no devuelva menos resultados de los que hay.
  // (Sin ESCAPE explícito: la barra invertida ya es el escape por default
  // de LIKE en Postgres, así que escapeLike() ya alcanza con eso.)
  // Sin texto para buscar no hay límite: es el modo "mostrame a todos" para
  // elegir de una lista en vez de tener que escribir el nombre, así que
  // cortarla en 15 dejaría afuera a cualquier grupo un poco grande.
  try {
    const result = q
      ? await pool.query(
          `select id, name, elo_rating, tier, previous_tier from users
           where group_id = $1 and name_lower like $2 and not (id = any($3::uuid[]))
           order by name_lower limit 15`,
          [groupId, '%' + escapeLike(q.toLowerCase()) + '%', excludeIds],
        )
      : await pool.query(
          `select id, name, elo_rating, tier, previous_tier from users
           where group_id = $1 and not (id = any($2::uuid[]))
           order by name_lower`,
          [groupId, excludeIds],
        )

    res.status(200).json(attachTiers(result.rows, await seasonStarted(pool, groupId)))
  } catch (err) {
    console.error('users/search failed', err)
    res.status(500).json({ error: 'No se pudo buscar' })
  }
}
