import { useEffect, useState } from 'react'
import type { Group, User } from '../types'
import { formatDate } from '../lib/formatDate'
import { ScreenHeader } from './ScreenHeader'
import { ConfirmDialog } from './Dialog'

interface SuperAdminGroupRow {
  id: string
  name: string
  emoji: string | null
  color: string | null
  created_at: string
  member_count: string
  match_count: string
}

export function SuperAdminScreen({
  currentUser,
  currentGroup,
  onBack,
}: {
  currentUser: User
  currentGroup: Group
  onBack: () => void
}) {
  const [groups, setGroups] = useState<SuperAdminGroupRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<SuperAdminGroupRow | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    fetch(`/api/groups?superAdmin=1&requesterId=${currentUser.id}`)
      .then((r) => (r.ok ? (r.json() as Promise<SuperAdminGroupRow[]>) : Promise.reject()))
      .then(setGroups)
      .catch(() => setError('No se pudo cargar la lista de grupos.'))
  }, [currentUser.id])

  const confirmDelete = async () => {
    if (!pendingDelete) return
    setBusyId(pendingDelete.id)
    setError(null)
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'super_admin_delete_group', requesterId: currentUser.id, groupId: pendingDelete.id }),
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        setError(data?.error ?? 'No se pudo borrar el grupo.')
        return
      }
      setGroups((prev) => (prev ? prev.filter((g) => g.id !== pendingDelete.id) : prev))
    } catch {
      setError('No se pudo conectar. Revisá la conexión.')
    } finally {
      setBusyId(null)
      setPendingDelete(null)
    }
  }

  return (
    <div className="screen-fill flex flex-col">
      <ScreenHeader title="Super admin" subtitle="Todos los grupos de la app" onBack={onBack} />

      <div className="flex-1 overflow-y-auto min-h-0 space-y-2.5 pb-4">
        {error && (
          <p className="text-sm text-center" style={{ color: '#d9695f' }}>
            {error}
          </p>
        )}

        {groups === null && !error && <p className="text-center opacity-60 py-6 text-sm">Cargando...</p>}

        {groups?.length === 0 && <p className="text-center opacity-60 py-6 text-sm">No hay ningún grupo creado.</p>}

        {groups?.map((g) => {
          const isOwnGroup = g.id === currentGroup.id
          return (
            <div
              key={g.id}
              className="rounded-xl border p-3.5 flex items-center gap-3"
              style={{ borderColor: 'rgba(203, 170, 106, 0.25)', backgroundColor: 'rgba(203, 170, 106, 0.04)' }}
            >
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate" style={{ color: 'var(--color-paper-50)' }}>
                  {g.emoji ? `${g.emoji} ` : ''}
                  {g.name}
                  {isOwnGroup && <span className="ml-2 text-xs opacity-50">(el tuyo)</span>}
                </p>
                <p className="text-xs opacity-60">
                  {g.member_count} miembro{g.member_count === '1' ? '' : 's'} · {g.match_count} partido
                  {g.match_count === '1' ? '' : 's'} · creado el {formatDate(g.created_at)}
                </p>
              </div>
              {!isOwnGroup && (
                <button
                  type="button"
                  onClick={() => setPendingDelete(g)}
                  disabled={busyId === g.id}
                  className="text-xs font-bold px-2 py-1.5 rounded-md border shrink-0 disabled:opacity-30"
                  style={{ borderColor: '#8a3f38', color: '#d9695f' }}
                >
                  Borrar
                </button>
              )}
            </div>
          )
        })}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="¿Borrar este grupo?"
        message={
          pendingDelete
            ? `Se va a borrar "${pendingDelete.name}" entero: sus ${pendingDelete.member_count} miembro${pendingDelete.member_count === '1' ? '' : 's'} y sus ${pendingDelete.match_count} partido${pendingDelete.match_count === '1' ? '' : 's'}. Esto no se puede deshacer.`
            : ''
        }
        confirmLabel="Borrar grupo"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
