import { Overlay } from './Dialog'
import { SHARE_VARIANT_TITLE, type ShareVariant } from '../lib/shareImage'

// Muestra las imágenes ya armadas, tal como se van a compartir: se elige
// mirando, no leyendo una descripción.
export function ShareVariantPicker({
  open,
  variants,
  previews,
  failed,
  onPick,
  onCancel,
}: {
  open: boolean
  variants: ShareVariant[]
  // La dirección de cada imagen; falta mientras se está armando.
  previews: Partial<Record<ShareVariant, string>>
  failed: boolean
  onPick: (variant: ShareVariant) => void
  onCancel: () => void
}) {
  if (!open) return null

  return (
    <Overlay onDismiss={onCancel}>
      <h3 className="font-poster text-xl mb-1 text-center" style={{ color: 'var(--color-paper-50)' }}>
        Compartir resultado
      </h3>
      <p className="text-sm opacity-70 mb-4 text-center" style={{ color: 'var(--color-paper-100)' }}>
        {failed
          ? 'No se pudo armar la imagen. Probá de nuevo.'
          : variants.length > 1
            ? 'Tocá la que quieras mandar.'
            : 'Tocá la imagen para mandarla.'}
      </p>

      {!failed && (
        <div className="flex justify-center gap-3">
          {variants.map((v) => (
            <button
              key={v}
              type="button"
              disabled={!previews[v]}
              onClick={() => onPick(v)}
              className="flex-1 min-w-0 max-w-[170px] active:scale-[0.97] transition-transform"
            >
              <span className="bandeja block aspect-[9/16] overflow-hidden" style={{ borderRadius: 14 }}>
                {previews[v] ? (
                  <img src={previews[v]} alt="" className="block w-full h-full" />
                ) : (
                  <span className="flex h-full items-center justify-center text-xs opacity-60">Armando...</span>
                )}
              </span>
              <span className="block mt-2 text-sm font-bold" style={{ color: 'var(--color-ember-400)' }}>
                {SHARE_VARIANT_TITLE[v]}
              </span>
            </button>
          ))}
        </div>
      )}

      <button type="button" onClick={onCancel} className="btn-madera w-full mt-4 py-2.5 rounded-xl font-bold">
        Cancelar
      </button>
    </Overlay>
  )
}
