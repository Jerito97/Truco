-- Multi-grupo, paso 2: migración de datos. Crea el grupo "Google" y le
-- asigna TODO lo que ya existe. No borra ni modifica ninguna fila existente
-- más que completarle el group_id que quedó nulo en el paso 1.
--
-- Idempotente: si se corre dos veces, la segunda vez no encuentra nada con
-- group_id nulo y no hace nada (salvo que ya exista un grupo "Google" creado
-- por otra vía, en cuyo caso el "where not exists" de abajo evita duplicarlo).

do $$
declare
  google_id uuid;
  creator_id uuid;
  code text;
  alphabet text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; -- sin 0/O, 1/I/L
begin
  if exists (select 1 from groups where name = 'Google') then
    select id into google_id from groups where name = 'Google' limit 1;
  else
    -- El admin de hoy (el más antiguo, si hay varios) queda como creador del
    -- grupo. Si todavía no hay ningún admin (base nueva/vacía), el primer
    -- usuario que exista pasa a ser el creador.
    select id into creator_id from users where is_admin = true order by created_at asc limit 1;
    if creator_id is null then
      select id into creator_id from users order by created_at asc limit 1;
    end if;

    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, (floor(random() * length(alphabet)) + 1)::int, 1);
    end loop;

    insert into groups (name, emoji, color, invite_code, invite_code_expires_at, created_by)
    values ('Google', '🎴', '#c9a227', code, now() + interval '7 days', creator_id)
    returning id into google_id;
  end if;

  update users set group_id = google_id where group_id is null;
  update matches set group_id = google_id where group_id is null;
  update live_matches set group_id = google_id where group_id is null;
  update tournaments set group_id = google_id where group_id is null;
  update admin_audit_log set group_id = google_id where group_id is null;
  update match_elo me set group_id = google_id
    from matches m where m.id = me.match_id and me.group_id is null;

  insert into group_members (group_id, user_id, role, status, joined_at)
  select google_id, u.id, case when u.is_admin then 'admin' else 'miembro' end, 'activo', u.created_at
  from users u
  where u.group_id = google_id
    and not exists (
      select 1 from group_members gm where gm.group_id = google_id and gm.user_id = u.id
    );
end $$;
