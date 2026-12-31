import { useEffect, useState } from 'react'
import type { MovePreview } from '../../api/_lib/moveMatch'
import { DialogButtons, Overlay } from './Dialog'

// Pasa un partido y su gente a un grupo nuevo. Solo para el super admin (el
// servidor lo vuelve a chequear, ver api/admin/matches.ts).
export function MoveMatchDialog({
  matchId,
  requesterId,
  groupName,
  onClose,
  onMoved,
}: {
  matchId: string
  requesterId: string
  groupName: string
  onClose: () => void
  onMoved: () => void
}) {
  const [preview, setPreview] = useState<MovePreview | null>(null)
  const [stayIds, setStayIds] = useState<string[]>([])
  const [adminId, setAdminId] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ inviteCode: string; eloOk: boolean } | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetch(`/api/admin/matches?resource=move&matchId=${matchId}&requesterId=${encodeURIComponent(requesterId)}`)
      .then(async (r) => {
        const data = await r.json()
        if (!r.ok) throw new Error(data.error)
        const p = data as MovePreview
        const stay = p.players.filter((x) => x.mustStay).map((x) => x.id)
        setPreview(p)
        setStayIds(stay)
        setAdminId(p.players.find((x) => x.id === p.recordedBy)?.id ?? stay[0] ?? p.players[0].id)
      })
      .catch((e: Error) => setError(e.message || 'No se pudo cargar el partido.'))
  }, [matchId, requesterId])

  const move = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/matches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'move-match', requesterId, matchId, name: name.trim(), stayIds, adminId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) setError(data.error ?? 'No se pudo pasar el partido.')
      else {
        setDone(data)
        onMoved()
      }
    } catch {
      setError('No se pudo conectar.')
    } finally {
      setBusy(false)
    }
  }

  const newName = name.trim() || 'el grupo nuevo'

  return (
    <Overlay onDismiss={busy ? undefined : onClose}>
      <h3 className="font-poster text-xl mb-3" style={{ color: 'var(--color-paper-50)' }}>
        {done ? 'Listo' : 'Pasar a otro grupo'}
      </h3>
      {done ? (
        <div className="text-sm space-y-3" style={{ color: 'var(--color-paper-100)' }}>
          <p>
            El partido ya está en "{newName}". A {preview?.players.find((p) => p.id === adminId)?.name} le aparece solo cuando
            abra Osobuco. Este código es por si no le aparece:
          </p>
          <p className="font-poster text-2xl tracking-[0.2em] text-center" style={{ color: 'var(--color-ember-500)' }}>
            {done.inviteCode}
          </p>
          {!done.eloOk && <p style={{ color: '#ef8a7e' }}>Faltó actualizar el Elo: tocá "Recalcular Elo ahora".</p>}
          <DialogButtons
            cancelLabel="Cerrar"
            confirmLabel={copied ? 'Copiado' : 'Copiar código'}
            onCancel={onClose}
            onConfirm={() => navigator.clipboard?.writeText(done.inviteCode).then(() => setCopied(true))}
          />
        </div>
      ) : (
        <>
          {!preview && !error && <p className="text-center opacity-60 py-4">Cargando...</p>}
          {preview && (
            <div className="space-y-3 text-sm" style={{ color: 'var(--color-paper-100)' }}>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nombre del grupo nuevo"
                aria-label="Nombre del grupo nuevo"
                maxLength={60}
                className="campo w-full rounded-lg px-3 py-2.5 outline-none"
              />
              <div className="divide-y" style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}>
                {preview.players.map((p) => {
                  const stays = stayIds.includes(p.id)
                  return (
                    <div key={p.id} className="flex items-center gap-2 py-2">
                      <div className="flex-1 min-w-0">
                        <p className="truncate">{p.name}</p>
                        {p.mustStay && <p className="text-xs opacity-50">Tiene otras cosas en {groupName}</p>}
                      </div>
                      <button
                        type="button"
                        aria-pressed={stays}
                        aria-label={`${p.name}: ${stays ? 'se queda' : 'se va'}`}
                        disabled={p.mustStay || busy}
                        onClick={() => setStayIds((s) => (stays ? s.filter((id) => id !== p.id) : [...s, p.id]))}
                        className={`${stays ? 'btn-oro' : 'btn-madera'} text-xs font-bold w-20 py-1.5 rounded-md shrink-0 disabled:opacity-60`}
                      >
                        {stays ? 'Se queda' : 'Se va'}
                      </button>
                    </div>
                  )
                })}
              </div>
              <label className="block">
                <span className="text-xs opacity-60">Administrador del grupo nuevo</span>
                <select
                  value={adminId}
                  onChange={(e) => setAdminId(e.target.value)}
                  className="campo w-full rounded-lg px-3 py-2.5 outline-none mt-1"
                >
                  {preview.players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs opacity-60">
                Los que se van desaparecen de {groupName}. Los que se quedan están en los dos, con un Elo aparte en cada uno. El
                partido deja de contar en {groupName}. No se puede deshacer.
              </p>
            </div>
          )}
          {error && (
            <p className="text-sm mt-3" style={{ color: '#ef8a7e' }}>
              {error}
            </p>
          )}
          <DialogButtons
            cancelLabel="Cancelar"
            confirmLabel={busy ? 'Pasando...' : 'Pasar'}
            confirmDisabled={busy || !preview || !name.trim()}
            onCancel={() => !busy && onClose()}
            onConfirm={move}
          />
        </>
      )}
    </Overlay>
  )
}
