// Abre el menú de compartir del celular con una imagen ya armada; donde no
// existe (una compu), la descarga. Tira error si la persona cancela.
export async function shareBlob(blob: Blob, filename: string, text: string): Promise<void> {
  const file = new File([blob], filename, { type: 'image/jpeg' })
  const shareData = { files: [file], title: 'Osobuco', text }
  if (navigator.canShare?.(shareData)) {
    await navigator.share(shareData)
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
