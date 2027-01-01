import { useEffect, useState } from 'react'
import { GENES } from '../lib/adn'
import { ADN_IMAGES, generateAdnImageBlob, type AdnImageId } from '../lib/adnImage'
import type { AdnImageData } from '../lib/adnImageData'
import { shareBlob } from '../lib/shareBlob'
import { ShareIcon } from './icons'

type Ready = { blob: Blob; url: string } | 'falla'

// La última pantalla: se elige una de las tres imágenes y se comparte esa.
// `data` no cambia mientras la pantalla está abierta.
export function ShareScene({ data, self, onRestart }: { data: AdnImageData; self: boolean; onRestart: () => void }) {
  const [id, setId] = useState<AdnImageId>('adn')
  const [images, setImages] = useState<Partial<Record<AdnImageId, Ready>>>({})

  // Se arman las tres al llegar y no al tocar: iOS no abre el menú de
  // compartir si pasa mucho entre el toque y el pedido.
  useEffect(() => {
    let alive = true
    const urls: string[] = []
    void (async () => {
      for (const model of ADN_IMAGES) {
        const blob = await generateAdnImageBlob(model.id, data).catch(() => null)
        if (!alive) return
        const url = blob && URL.createObjectURL(blob)
        if (url) urls.push(url)
        setImages((all) => ({ ...all, [model.id]: blob && url ? { blob, url } : 'falla' }))
      }
    })()
    return () => {
      alive = false
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [data])

  const title = GENES[data.adn.top].title
  const image = images[id]
  const ready = image && image !== 'falla' ? image : null
  const share = async () => {
    if (!ready) return
    const text = self ? `Mi ADN de truco: ${title}` : `El ADN de truco de ${data.name}: ${title}`
    // Si cancela el menú, se queda acá.
    await shareBlob(ready.blob, `osobuco-${id}.jpg`, text).catch(() => undefined)
  }

  return (
    <>
      <div className="adn-aire adn-imagen">
        {ready && <img key={id} src={ready.url} alt={`${data.name}: ${title}`} />}
        {image === 'falla' && <p>No se pudo armar la imagen.</p>}
      </div>
      <div className="adn-modelos" role="group" aria-label="Diseño de la imagen">
        {ADN_IMAGES.map((m) => (
          <button key={m.id} type="button" aria-pressed={m.id === id} onClick={() => setId(m.id)}>
            {m.label}
          </button>
        ))}
      </div>
      <button type="button" onClick={share} disabled={!ready} className="btn-laca w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold disabled:opacity-50">
        <ShareIcon className="w-4 h-4" />
        Compartir
      </button>
      <button type="button" onClick={onRestart} className="self-center px-4 py-2 font-bold text-sm" style={{ color: 'var(--color-ember-500)' }}>
        Ver de nuevo
      </button>
    </>
  )
}
