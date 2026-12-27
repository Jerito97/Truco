import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

export function Overlay({ children, onDismiss }: { children: ReactNode; onDismiss?: () => void }) {
  // Paridad con lo que daban gratis los confirm()/prompt() nativos que
  // reemplaza este diálogo: Escape y tocar afuera también cancelan.
  useEffect(() => {
    if (!onDismiss) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onDismiss])

  return (
    <div
      data-testid="dialog-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center px-6"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.6)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss?.()
      }}
    >
      <div
        className="panel w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl p-5"
      >
        {children}
      </div>
    </div>
  )
}

export function DialogButtons({
  cancelLabel,
  confirmLabel,
  danger,
  onCancel,
  onConfirm,
  confirmDisabled,
}: {
  cancelLabel: string
  confirmLabel: string
  danger?: boolean
  onCancel: () => void
  onConfirm: () => void
  confirmDisabled?: boolean
}) {
  return (
    <div className="grid grid-cols-2 gap-3 mt-5">
      <button
        type="button"
        onClick={onCancel}
        className="btn-madera py-2.5 rounded-xl font-bold"
      >
        {cancelLabel}
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={confirmDisabled}
        className={`py-2.5 rounded-xl font-bold disabled:opacity-40 ${danger ? 'btn-peligro' : 'btn-laca'}`}
      >
        {confirmLabel}
      </button>
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  if (!open) return null
  return (
    <Overlay onDismiss={onCancel}>
      <h3 className="font-poster text-xl mb-2" style={{ color: 'var(--color-paper-50)' }}>
        {title}
      </h3>
      <p className="text-sm opacity-80" style={{ color: 'var(--color-paper-100)' }}>
        {message}
      </p>
      <DialogButtons
        cancelLabel={cancelLabel}
        confirmLabel={confirmLabel}
        danger={danger}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    </Overlay>
  )
}

export function PromptDialog({
  open,
  title,
  placeholder,
  confirmLabel = 'Guardar',
  cancelLabel = 'Cancelar',
  onSubmit,
  onCancel,
}: {
  open: boolean
  title: string
  placeholder?: string
  confirmLabel?: string
  cancelLabel?: string
  onSubmit: (value: string) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState('')

  // Arranca vacío cada vez que se abre (en vez de arrastrar lo que había
  // quedado tipeado la última vez que se usó este diálogo).
  useEffect(() => {
    if (open) setValue('')
  }, [open])

  if (!open) return null

  const submit = () => {
    const trimmed = value.trim()
    if (!trimmed) return
    onSubmit(trimmed)
  }

  return (
    <Overlay onDismiss={onCancel}>
      <h3 className="font-poster text-xl mb-3" style={{ color: 'var(--color-paper-50)' }}>
        {title}
      </h3>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        placeholder={placeholder}
        autoFocus
        className="campo w-full rounded-lg px-3 py-2.5 outline-none"
      />
      <DialogButtons
        cancelLabel={cancelLabel}
        confirmLabel={confirmLabel}
        onCancel={onCancel}
        onConfirm={submit}
        confirmDisabled={!value.trim()}
      />
    </Overlay>
  )
}
