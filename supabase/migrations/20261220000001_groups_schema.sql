-- Multi-grupo, paso 1: esquema nuevo. Solo ADD — no borra ni renombra nada
-- que ya exista. group_id queda NULLABLE acá a propósito: el backfill real
-- (asignar todo a un grupo) pasa en la migración de datos siguiente, y recién
-- ahí se pone NOT NULL.

create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  emoji text,
  color text,
  invite_code text,
  invite_code_expires_at timestamptz,
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);

create table if not exists group_members (
  group_id uuid not null references groups(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null default 'miembro' check (role in ('admin', 'miembro')),
  status text not null default 'activo' check (status in ('activo', 'ex_miembro')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on group_members (user_id);
create index if not exists group_members_group_idx on group_members (group_id) where status = 'activo';

alter table users add column if not exists group_id uuid references groups(id);
alter table matches add column if not exists group_id uuid references groups(id);
alter table live_matches add column if not exists group_id uuid references groups(id);
alter table tournaments add column if not exists group_id uuid references groups(id);
alter table admin_audit_log add column if not exists group_id uuid references groups(id);
-- match_elo no tiene foreign key a groups (mismo motivo que no tiene FK a
-- users: no puede romper un recálculo entero si algo se borra). Queda
-- desnormalizado para que las queries y las policies de RLS no necesiten
-- un join a matches en cada fila.
alter table match_elo add column if not exists group_id uuid;

create index if not exists users_group_idx on users (group_id);
create index if not exists matches_group_idx on matches (group_id);
create index if not exists live_matches_group_idx on live_matches (group_id);
create index if not exists tournaments_group_idx on tournaments (group_id);
create index if not exists match_elo_group_idx on match_elo (group_id);
create index if not exists admin_audit_log_group_idx on admin_audit_log (group_id);
