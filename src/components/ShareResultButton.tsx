import { useEffect, useRef, useState } from 'react'
import { ShareIcon } from './icons'
import { ShareVariantPicker } from './ShareVariantPicker'
import { availableShareVariants, generateShareImageBlob } from '../lib/shareImage'
import type { ShareableMatch, ShareVariant } from '../lib/shareImage'

interface ReadyImage {
  blob: Blob
  url: string
}

// Botón de compartir de MatchSummary (partido recién terminado) y
// MatchDetailScreen (uno ya guardado en Historial). Las imágenes se arman al
// abrir el selector y no al elegir: así se ven antes de mandarlas y, al tocar
// una, el menú de compartir del celular sale en el acto (iOS lo bloquea si
// pasa mucho entre el toque y el pedido).
export function ShareResultButton({
  match,
  shareText,
  label = 'Compartir resultado',
}: {
  match: ShareableMatch
  shareText: string
  label?: string
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [images, setImages] = useState<Partial<Record<ShareVariant, ReadyImage>>>({})
  const [failed, setFailed] = useState(false)
  // Cada apertura tiene su número: si se cierra mientras una imagen se está
  // armando, esa imagen llega tarde y se descarta.
  const session = useRef(0)
  const urls = useRef<string[]>([])

  const variants = availableShareVariants(match)

  const close = () => {
    session.current++
    urls.current.forEach((url) => URL.revokeObjectURL(url))
    urls.current = []
    setPickerOpen(false)
    setImages({})
  }

  useEffect(
    () => () => {
      session.current++
      urls.current.forEach((url) => URL.revokeObjectURL(url))
    },
    [],
  )

  const open = async () => {
    const current = ++session.current
    setFailed(false)
    setPickerOpen(true)
    for (const variant of variants) {
      const blob = await generateShareImageBlob(match, variant).catch(() => null)
      if (session.current !== current) return
      if (!blob) {
        setFailed(true)
        return
      }
      const url = URL.createObjectURL(blob)
      urls.current.push(url)
      setImages((prev) => ({ ...prev, [variant]: { blob, url } }))
    }
  }

  const share = async (variant: ShareVariant) => {
    const image = images[variant]
    if (!image) return
    const file = new File([image.blob], 'osobuco-resultado.jpg', { type: 'image/jpeg' })
    const shareData = { files: [file], title: 'Osobuco', text: shareText }
    try {
      if (navigator.canShare?.(shareData)) {
        await navigator.share(shareData)
      } else {
        const url = URL.createObjectURL(image.blob)
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 10000)
      }
      close()
    } catch {
      // Canceló el menú de compartir: el selector queda abierto, por si quería
      // mandar la otra.
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="btn-madera w-full flex items-center justify-center gap-2 py-3 rounded-2xl font-bold"
      >
        <ShareIcon className="w-4 h-4" />
        {label}
      </button>

      <ShareVariantPicker
        open={pickerOpen}
        variants={variants}
        previews={Object.fromEntries(Object.entries(images).map(([v, image]) => [v, image.url]))}
        failed={failed}
        onPick={share}
        onCancel={close}
      />
    </>
  )
}
