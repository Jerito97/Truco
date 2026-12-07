import { getPool } from './db.js'

let ready: Promise<void> | null = null

async function createSchema(): Promise<void> {
  const pool = getPool()

  try {
    await pool.query('create extension if not exists pgcrypto')
  } catch {
    // En bases donde ya viene gen_random_uuid() de fábrica (o sin permiso para
    // crear extensiones) esto puede fallar sin problema: seguimos igual.
  }

  await pool.query(`
    create table if not exists users (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      name_lower text generated always as (lower(name)) stored,
      created_at timestamptz not null default now()
    )
  `)
  await pool.query('create unique index if not exists users_name_lower_idx on users (name_lower)')
  await pool.query('alter table users add column if not exists is_admin boolean not null default false')
  await pool.query('alter table users add column if not exists elo_rating int not null default 1000')
  // El Elo se guarda sin redondear (double precision) para que el error de
  // redondeo no se vaya acumulando partido a partido; el redondeo pasa a ser
  // cosa de cada endpoint, justo antes de mandarlo al frontend (ver
  // roundElo en api/_lib/elo.ts). "int" ya no alcanza desde que el motor
  // empezó a guardar deltas con decimales.
  await pool.query('alter table users alter column elo_rating type double precision')

  // Datos para el tier relativo (ver api/_lib/tier.ts): se recalculan y se
  // guardan acá cada vez que se procesa un partido (api/_lib/eloRecompute.ts),
  // en vez de derivarse al toque, porque el tier de cada uno depende de cómo
  // están parados TODOS los demás, no solo de su propio Elo.
  await pool.query('alter table users add column if not exists peak_elo double precision not null default 1000')
  await pool.query('alter table users add column if not exists matches_won int not null default 0')
  await pool.query('alter table users add column if not exists matches_played int not null default 0')
  await pool.query('alter table users add column if not exists elo_reached_at timestamptz')
  await pool.query('alter table users add column if not exists tier int')
  // El tier de antes del último recálculo, para poder mostrar si subió o
  // bajó (ver api/leaderboard.ts) sin tener que guardar un historial aparte.
  await pool.query('alter table users add column if not exists previous_tier int')

  await pool.query(`
    create table if not exists matches (
      id uuid primary key default gen_random_uuid(),
      team_a_name text not null,
      team_b_name text not null,
      team_a_player_ids uuid[] not null,
      team_b_player_ids uuid[] not null,
      team_a_player_names text[] not null,
      team_b_player_names text[] not null,
      score_a int not null,
      score_b int not null,
      winner text not null check (winner in ('A', 'B')),
      pica_pica_played boolean not null default false,
      pica_pica_total_a int not null default 0,
      pica_pica_total_b int not null default 0,
      played_at timestamptz not null default now()
    )
  `)
  await pool.query('create index if not exists matches_team_a_idx on matches using gin (team_a_player_ids)')
  await pool.query('create index if not exists matches_team_b_idx on matches using gin (team_b_player_ids)')
  await pool.query(
    "alter table matches add column if not exists pica_pica_rounds jsonb not null default '[]'::jsonb",
  )
  await pool.query('alter table matches add column if not exists client_id text')
  // Nulo para los partidos guardados antes de este campo (no hay forma de
  // reconstruirlo después del hecho).
  await pool.query('alter table matches add column if not exists duration_seconds int')
  // Lista vacía en los partidos guardados antes de este campo: cada toque de
  // "+1"/la diferencia del pica-pica, con el segundo del partido en que pasó,
  // para poder dibujar la progresión del marcador en el tiempo.
  await pool.query(
    "alter table matches add column if not exists score_events jsonb not null default '[]'::jsonb",
  )
  // Partido ya guardado que se reintenta (reinicio de la app antes de vaciar
  // la cola local, doble POST, etc.): el client_id identifica ese partido
  // desde el dispositivo, así el insert de abajo lo ignora en vez de duplicarlo.
  await pool.query(
    'create unique index if not exists matches_client_id_idx on matches (client_id) where client_id is not null',
  )
  // Quién estaba logueado en el dispositivo que creó este partido (no
  // necesariamente uno de los jugadores: cualquiera puede anotar un partido
  // ajeno). Nulo en los partidos guardados antes de este campo. Es solo para
  // auditoría desde el panel de administrador, no se muestra en ningún otro
  // lado ni afecta el Elo.
  await pool.query('alter table matches add column if not exists recorded_by_user_id uuid references users(id)')

  // Partido que se está jugando ahora mismo en algún dispositivo: se
  // actualiza solo (sin que quien anota toque nada aparte de sumar o restar
  // puntos) para que el resto del grupo lo vea "en vivo" desde el Inicio. No
  // tiene relación con la tabla matches (esa solo recibe partidos
  // terminados): esta fila se borra apenas el partido termina o se descarta,
  // o sola a las 12hs sin cambios si el dispositivo lo abandonó a mitad de
  // partido sin avisar (ver el filtro en el GET ?live=1).
  await pool.query(`
    create table if not exists live_matches (
      id text primary key,
      team_a_name text not null,
      team_b_name text not null,
      team_a_player_names text[] not null,
      team_b_player_names text[] not null,
      score_a int not null,
      score_b int not null,
      updated_at timestamptz not null default now()
    )
  `)
  // Cada toque de "+1" (o la diferencia del pica-pica), igual que
  // score_events en matches: para poder mostrar la progresión del partido
  // en vivo (no solo el marcador actual) desde la tarjeta de "en vivo
  // ahora" en Inicio. started_at es de cuándo arrancó el partido en el
  // dispositivo que lo juega, no de cuándo se creó esta fila (updated_at ya
  // cumple ese rol): sirve para que el eje de tiempo del gráfico refleje la
  // duración real jugada hasta ahora, no solo hasta el último punto.
  await pool.query("alter table live_matches add column if not exists score_events jsonb not null default '[]'::jsonb")
  await pool.query('alter table live_matches add column if not exists started_at timestamptz')

  await pool.query(`
    create table if not exists tournaments (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      format text not null check (format in ('eliminacion', 'todos_contra_todos')),
      teams jsonb not null,
      board jsonb not null,
      status text not null default 'en_curso' check (status in ('en_curso', 'finalizado')),
      champion_team_index int,
      created_by uuid not null references users(id),
      created_at timestamptz not null default now(),
      finished_at timestamptz
    )
  `)
  await pool.query('create index if not exists tournaments_status_idx on tournaments (status)')

  // Qué hizo cada administrador desde el panel (editar/borrar un partido,
  // renombrar/fusionar/borrar un usuario, dar o sacar el rol de admin,
  // recalcular el Elo a mano, borrar un torneo). actor_user_id sin foreign
  // key a propósito, igual que en match_elo: si se borra al admin que hizo
  // la acción, el registro de que la hizo tiene que seguir existiendo.
  await pool.query(`
    create table if not exists admin_audit_log (
      id uuid primary key default gen_random_uuid(),
      actor_user_id uuid not null,
      action text not null,
      target_id text,
      details jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    )
  `)
  await pool.query('create index if not exists admin_audit_log_created_at_idx on admin_audit_log (created_at desc)')

  // Historial de Elo por jugador y por partido (los de la temporada en
  // curso se borran y se vuelven a llenar enteros cada vez que se
  // recalcula, nunca se actualizan fila por fila; los de temporadas ya
  // cerradas quedan de archivo para siempre: ver api/_lib/eloRecompute.ts
  // y api/_lib/season.ts). user_id no tiene foreign key a propósito,
  // igual que team_a_player_ids/team_b_player_ids en matches: si se borra
  // un usuario que ya jugó partidos, su id sigue apareciendo en el
  // historial, y un FK acá rompería el recálculo entero (todo o nada) para
  // siempre en ese caso.
  await pool.query(`
    create table if not exists match_elo (
      match_id uuid not null references matches(id) on delete cascade,
      user_id uuid not null,
      elo_before int not null,
      elo_team_delta int not null,
      elo_pica_delta int not null,
      elo_after int not null,
      primary key (match_id, user_id)
    )
  `)
  // Mismo motivo que users.elo_rating de arriba: estas 4 columnas pasaron a
  // guardar deltas con decimales (sin redondear) en vez de enteros.
  await pool.query('alter table match_elo alter column elo_before type double precision')
  await pool.query('alter table match_elo alter column elo_team_delta type double precision')
  await pool.query('alter table match_elo alter column elo_pica_delta type double precision')
  await pool.query('alter table match_elo alter column elo_after type double precision')

  // La app nunca usa la API REST de Supabase (solo se conecta por Postgres
  // directo con DATABASE_URL), pero activamos RLS igual para que las tablas
  // no queden expuestas por esa vía. Al no definir policies, esa API no
  // devuelve ni deja tocar ninguna fila; nuestra conexión no se ve afectada
  // porque usa el rol dueño de la base, que no está sujeto a RLS.
  await pool.query('alter table users enable row level security')
  await pool.query('alter table matches enable row level security')
  await pool.query('alter table live_matches enable row level security')
  await pool.query('alter table tournaments enable row level security')
  await pool.query('alter table match_elo enable row level security')
}

export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = createSchema().catch((err) => {
      ready = null
      throw err
    })
  }
  return ready
}
