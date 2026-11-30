-- Correr esto una sola vez en el editor SQL de la base Postgres de Vercel
-- (pestaña "Storage" del proyecto -> tu base de datos -> "Query").

create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_lower text generated always as (lower(name)) stored,
  created_at timestamptz not null default now(),
  is_admin boolean not null default false,
  elo_rating int not null default 1000
);

create unique index if not exists users_name_lower_idx on users (name_lower);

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
  pica_pica_rounds jsonb not null default '[]'::jsonb,
  client_id text,
  duration_seconds int,
  played_at timestamptz not null default now()
);

create index if not exists matches_team_a_idx on matches using gin (team_a_player_ids);
create index if not exists matches_team_b_idx on matches using gin (team_b_player_ids);
create unique index if not exists matches_client_id_idx on matches (client_id) where client_id is not null;

create table if not exists live_matches (
  id text primary key,
  team_a_name text not null,
  team_b_name text not null,
  team_a_player_names text[] not null,
  team_b_player_names text[] not null,
  score_a int not null,
  score_b int not null,
  updated_at timestamptz not null default now()
);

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
);

create index if not exists tournaments_status_idx on tournaments (status);

-- Historial de Elo por jugador y por partido (se borra y se vuelve a llenar
-- entero cada vez que se recalcula, nunca se actualiza fila por fila: ver
-- api/_lib/elo.ts). user_id no tiene foreign key a propósito, igual que
-- team_a_player_ids/team_b_player_ids en matches: si se borra un usuario
-- que ya jugó partidos, su id sigue apareciendo en el historial, y un FK
-- acá rompería el recálculo entero (todo o nada) para siempre en ese caso.
create table if not exists match_elo (
  match_id uuid not null references matches(id) on delete cascade,
  user_id uuid not null,
  elo_before int not null,
  elo_team_delta int not null,
  elo_pica_delta int not null,
  elo_after int not null,
  primary key (match_id, user_id)
);

-- La app se conecta por Postgres directo (no usa la API REST de Supabase),
-- pero activamos RLS para que las tablas no queden expuestas por esa vía.
alter table users enable row level security;
alter table matches enable row level security;
alter table live_matches enable row level security;
alter table tournaments enable row level security;
alter table match_elo enable row level security;
