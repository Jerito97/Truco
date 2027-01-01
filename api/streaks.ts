import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getPool } from './_lib/db.js'
import { seasonStarted } from './_lib/seasonStarted.js'
import { ensureSchema } from './_lib/ensureSchema.js'
import { UUID_RE } from './_lib/validation.js'
import { CALIBRATION_GAMES } from './_lib/elo.js'
import { buildGroqRequestBody, extractGroqReplyText, isValidChatMessages, type ChatMessage } from './_lib/kak.js'

// El de arriba es el que se usa primero; si está saturado o rate-limiteado
// (429) se prueba con el siguiente en vez de insistir con el mismo que ya
// dijo que no — cambiar de modelo tiene más chances de funcionar que
// repetirle la pregunta al mismo que está colapsado. Groq va dando de baja
// modelos bastante seguido (llama-3.3-70b-versatile y llama-3.1-8b-instant,
// los que se usaban acá antes, dejaron de existir); si estos vuelven a tirar
// 404 de "modelo no encontrado", hay que revisar la lista vigente en
// https://console.groq.com/docs/models.
const GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']
const GROQ_ATTEMPT_TIMEOUT_MS = 4000

// El chat con "Kak" vive en este mismo archivo (en vez de un api/kak.ts
// aparte) por el mismo motivo que los torneos viven en matches.ts: el plan
// Hobby de Vercel tiene un tope de 12 funciones serverless y ya estábamos
// justo en el límite.
async function handleKak(req: VercelRequest, res: VercelResponse) {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) {
    res.status(500).json({ error: 'Falta configurar GROQ_API_KEY en las variables de entorno de Vercel.' })
    return
  }

  const messages = req.body?.messages as unknown
  if (!isValidChatMessages(messages)) {
    res.status(400).json({ error: 'Mensajes inválidos' })
    return
  }

  let lastStatus: number | null = null
  // Si ningún modelo responde ok, esto guarda por qué (timeout, DNS, lo que
  // sea) para poder mostrarlo en el mensaje de error: sin esto, un fallo de
  // red y un 429 de Groq se ven exactamente igual desde la app, y no hay
  // forma de saber cuál es sin meterse a los logs de Vercel.
  let lastErrorDetail: string | null = null

  for (const model of GROQ_MODELS) {
    try {
      const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(buildGroqRequestBody(messages as ChatMessage[], model)),
        // Si Groq se cuelga, que falle rápido y avise (o pruebe el siguiente
        // modelo) en vez de dejar al cliente esperando hasta que el límite de
        // tiempo de la función de Vercel la corte de mala manera (eso sí se
        // queda "pensando" para siempre en la app).
        signal: AbortSignal.timeout(GROQ_ATTEMPT_TIMEOUT_MS),
      })
      if (groqRes.ok) {
        const reply = extractGroqReplyText(await groqRes.json())
        if (!reply) {
          res.status(502).json({ error: 'Kak se quedó sin palabras. Probá de nuevo.' })
          return
        }
        res.status(200).json({ reply })
        return
      }

      lastStatus = groqRes.status
      const errText = await groqRes.text()
      lastErrorDetail = `${model}: HTTP ${groqRes.status} — ${errText.slice(0, 200)}`
      console.error('Groq respondió', model, groqRes.status, errText)
    } catch (err) {
      lastErrorDetail = `${model}: ${err instanceof Error ? `${err.name} — ${err.message}` : 'error desconocido'}`
      console.error('kak chat failed', model, err)
    }
  }

  res.status(502).json({
    error:
      lastStatus === 429 || lastStatus === 503
        ? 'Kak está saturado en este momento (mucha demanda en el modelo). Probá de nuevo en un ratito.'
        : `No se pudo conectar con Kak ahora. Probá de nuevo en un rato. (${lastErrorDetail ?? 'sin detalle'})`,
  })
}

// Separada del handler para poder testearla sin una base de datos: recibe
// las filas ya en orden cronológico ascendente.
export function computeStreaks(
  rows: { winner: 'A' | 'B'; team_a_player_ids: string[] }[],
  userId: string,
): { current: number; best: number } {
  let best = 0
  let running = 0
  for (const row of rows) {
    const onA = row.team_a_player_ids.includes(userId)
    const won = (onA && row.winner === 'A') || (!onA && row.winner === 'B')
    if (won) {
      running += 1
      if (running > best) best = running
    } else {
      running = 0
    }
  }
  // Como las filas vienen en orden cronológico, "running" al final es la
  // racha que sigue vigente hasta el partido más reciente (0 si el último
  // partido lo perdió).
  return { current: running, best }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'POST' && req.body?.resource === 'kak') {
    await handleKak(req, res)
    return
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  await ensureSchema()
  const pool = getPool()

  const userId = typeof req.query.userId === 'string' ? req.query.userId : ''
  if (!userId || !UUID_RE.test(userId)) {
    res.status(400).json({ error: 'Falta userId' })
    return
  }

  // Traemos TODO el historial del jugador porque la mejor racha puede estar en cualquier
  // punto: no alcanza con mirar solo los partidos más recientes.
  const result = await pool.query(
    `select winner, team_a_player_ids
     from matches
     where $1 = any(team_a_player_ids) or $1 = any(team_b_player_ids)
     order by played_at asc`,
    [userId],
  )

  const { current, best } = computeStreaks(result.rows, userId)

  // El tier ya viene calculado y guardado (ver api/_lib/tier.ts y
  // api/_lib/eloRecompute.ts): es relativo a todo el grupo, así que no se
  // puede derivar acá con un solo jugador.
  const userResult = await pool.query<{ tier: number | null; previous_tier: number | null; group_id: string | null }>(
    'select tier, previous_tier, group_id from users where id = $1',
    [userId],
  )
  const row = userResult.rows[0]
  const started = row?.group_id ? await seasonStarted(pool, row.group_id) : false
  const tier = started ? row.tier : null
  const previousTier = started ? row.previous_tier : null
  // Mismo conteo que el resto de la app: TODOS los partidos generales
  // jugados (ya los tenemos acá arriba, para la racha), sin importar el
  // formato ni si tuvieron pica-pica.
  const calibrating = result.rows.length < CALIBRATION_GAMES

  res.status(200).json({ current, best, tier, previousTier, calibrating })
}
