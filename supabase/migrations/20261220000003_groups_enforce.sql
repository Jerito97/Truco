-- Multi-grupo, paso 3: ahora que todo quedó con group_id asignado (paso 2),
-- lo hacemos obligatorio y cambiamos el índice de nombre único de global a
-- por-grupo. Si quedó algo sin migrar, el "set not null" de abajo falla solo
-- con un error claro (no sigue de largo silenciosamente).

alter table users alter column group_id set not null;
alter table matches alter column group_id set not null;
alter table live_matches alter column group_id set not null;
alter table tournaments alter column group_id set not null;
alter table match_elo alter column group_id set not null;
-- admin_audit_log se deja NULLABLE a propósito: una entrada de auditoría de
-- una acción que después borra o fusiona ese grupo tiene que poder seguir
-- existiendo igual (mismo criterio que ya usa esta tabla con actor_user_id,
-- sin foreign key, para no perder el registro de qué pasó).

-- El nombre deja de ser único en toda la app y pasa a serlo por grupo: la
-- misma persona puede llamarse "Ana" en dos grupos distintos, cada una con
-- su propio Elo e historial.
drop index if exists users_name_lower_idx;
create unique index if not exists users_group_name_lower_idx on users (group_id, name_lower);
