import { useEffect, useState } from 'react'
import type { Group, User } from '../types'
import { formatDate } from '../lib/formatDate'
import { ScreenHeader } from './ScreenHeader'
import { ShareIcon } from './icons'

// A diferencia del código que se ve en el panel de admin (que además
// permite regenerarlo y gestionar miembros), esto es solo para MIRAR y
// compartir el código vigente — lo puede abrir cualquier miembro activo del
// grupo, no hace falta ser admin. Pensado para el caso de alguien que
// perdió el acceso en otro dispositivo: cualquier compañero se lo puede
// pasar sin tener que entrar al panel de admin.
export function InviteCodeScreen({ currentUser, currentGroup, onBack }: { currentUser: User; currentGroup: Group; onBack: () => void }) {
  const [info, setInfo] = useState<{ inviteCode: string; inviteCodeExpiresAt: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetch(`/api/groups?id=${encodeURIComponent(currentGroup.id)}&memberId=${encodeURIComponent(currentUser.id)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ inviteCode: string; inviteCodeExpiresAt: string }>) : Promise.reject()))
      .then(setInfo)
      .catch(() => setError('No se pudo cargar el código de invitación.'))
  }, [currentGroup.id, currentUser.id])

  return (
    <div className="screen-fill flex flex-col">
      <ScreenHeader title="Código de invitación" subtitle={currentGroup.name} onBack={onBack} />

      <div className="flex-1 flex flex-col justify-center gap-4 min-h-0">
        {error && (
          <p className="text-sm text-center" style={{ color: '#d9695f' }}>
            {error}
          </p>
        )}

        {!info && !error && <p className="text-center opacity-60">Cargando...</p>}

        {info &&
          (() => {
            const codeExpired = new Date(info.inviteCodeExpiresAt) <= new Date()
            const shareText = `Unite a "${currentGroup.name}" en Osobuco. Código: ${info.inviteCode} — ${window.location.origin}/?join=${info.inviteCode}`
            const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`
            return (
              <div className="rounded-xl border p-5 space-y-4" style={{ borderColor: 'rgba(203, 170, 106, 0.25)' }}>
                <div className="text-center">
                  <p className="font-poster text-3xl tracking-[0.2em]" style={{ color: 'var(--color-ember-500)' }}>
                    {info.inviteCode}
                  </p>
                  <p className="text-xs opacity-60 mt-1">
                    {codeExpired ? 'Venció — pedile al admin que lo regenere' : `Vale hasta el ${formatDate(info.inviteCodeExpiresAt)}`}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(info.inviteCode).then(() => {
                        setCopied(true)
                        setTimeout(() => setCopied(false), 1500)
                      })
                    }}
                    className="flex-1 text-sm font-bold py-2.5 rounded-lg border"
                    style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
                  >
                    {copied ? 'Copiado' : 'Copiar código'}
                  </button>
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 flex items-center justify-center gap-1.5 text-sm font-bold py-2.5 rounded-lg border"
                    style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
                  >
                    <ShareIcon className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                </div>
              </div>
            )
          })()}
      </div>
    </div>
  )
}
