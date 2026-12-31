import type { Pool } from 'pg'

// Registro de qué hizo un administrador, para poder auditarlo después (quién
// editó o borró qué, cuándo). Separado de "quién anotó el partido"
// (recorded_by_user_id en matches, eso es de cualquier usuario jugando): esto
// es solo acciones hechas desde el panel de administrador.
export type AdminAction =
  | 'rename_user'
  | 'delete_user'
  | 'merge_users'
  | 'set_admin'
  | 'edit_match'
  | 'delete_match'
  | 'move_match'
  | 'recompute_elo'
  | 'delete_tournament'
  | 'regenerate_invite_code'
  | 'set_widget_key'
  | 'rename_group'
  | 'promote_admin'
  | 'kick_member'
  | 'leave_group'
  | 'delete_group'

export async function logAdminAction(
  pool: Pool,
  params: {
    actorUserId: string
    // Null solo para 'delete_group': ahí el grupo ya no existe al momento
    // de registrar la acción, así que no hay ningún group_id válido que
    // guardar (el nombre y las cifras quedan en `details`).
    groupId: string | null
    action: AdminAction
    targetId?: string | null
    details?: Record<string, unknown>
  },
): Promise<void> {
  // Nunca hacemos fallar la acción real del admin porque no se pudo
  // registrar en el log: eso sería peor que no tener el registro.
  try {
    await pool.query(
      `insert into admin_audit_log (actor_user_id, group_id, action, target_id, details)
       values ($1, $2, $3, $4, $5::jsonb)`,
      [params.actorUserId, params.groupId, params.action, params.targetId ?? null, JSON.stringify(params.details ?? {})],
    )
  } catch (err) {
    console.error('No se pudo registrar la acción de admin en el log', err)
  }
}
