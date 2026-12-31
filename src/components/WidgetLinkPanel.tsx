import { useState } from 'react'
import { ConfirmDialog } from './Dialog'
import { RefreshIcon } from './icons'

// Link de solo lectura para mostrar los últimos partidos en un widget del
// celular. No existe hasta que un admin lo crea.
export function WidgetLinkPanel({
  requesterId,
  widgetKey,
  onChange,
}: {
  requesterId: string
  widgetKey: string | null
  onChange: (widgetKey: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const link = widgetKey ? `${window.location.origin}/api/matches?widget=${widgetKey}` : null

  const save = async (replace: boolean) => {
    setConfirming(false)
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_widget_key', requesterId, replace }),
      })
      if (!res.ok) throw new Error()
      onChange(((await res.json()) as { widgetKey: string }).widgetKey)
      setCopied(false)
    } catch {
      setError(replace ? 'No se pudo cambiar el link.' : 'No se pudo crear el link.')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!link) return
    setError(null)
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setError('No se pudo copiar. Mantené apretado el link para copiarlo a mano.')
    }
  }

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide opacity-50 pl-1 mb-2.5">Link para el widget</p>
      <div className="panel rounded-xl p-3 space-y-3">
        {link ? (
          <>
            <p className="text-xs opacity-70 truncate select-all">{link}</p>
            <div className="flex gap-2">
              <button type="button" onClick={copy} className="btn-madera flex-1 text-sm font-bold py-2 rounded-lg">
                {copied ? 'Copiado' : 'Copiar'}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                disabled={busy}
                className="btn-madera flex-1 flex items-center justify-center gap-1.5 text-sm font-bold py-2 rounded-lg disabled:opacity-40"
                style={{ color: 'var(--color-ember-400)' }}
              >
                <RefreshIcon className="w-3.5 h-3.5" />
                {busy ? 'Cambiando...' : 'Cambiar link'}
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => save(false)}
            disabled={busy}
            className="btn-madera w-full text-sm font-bold py-2 rounded-lg disabled:opacity-40"
          >
            {busy ? 'Creando...' : 'Crear link'}
          </button>
        )}
        {error && (
          <p className="text-xs text-center" style={{ color: '#ef8a7e' }}>
            {error}
          </p>
        )}
      </div>
      <p className="text-xs opacity-50 mt-2 px-1">
        Quien tenga este link puede ver los últimos partidos del grupo, con nombres, resultados y fechas. No puede cambiar nada.
      </p>

      <ConfirmDialog
        open={confirming}
        title="¿Cambiar el link?"
        message="El link actual deja de andar al toque. Vas a tener que poner el nuevo en tu widget."
        confirmLabel="Cambiar"
        danger
        onConfirm={() => save(true)}
        onCancel={() => setConfirming(false)}
      />
    </div>
  )
}
