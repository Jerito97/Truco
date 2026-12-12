import { useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { ConfirmDialog } from './Dialog'

// Con registerType: 'prompt' (vite.config.ts) el service worker nuevo queda
// instalado y esperando en vez de tomar control solo: este aviso es lo que
// le da al usuario la oportunidad de decidir cuándo recargar, en vez de que
// la app se recargue sola en medio de un partido.
//
// Pop-up en vez de una barra fija arriba de todo: esa barra se solapaba con
// el notch/Dynamic Island en algunos celulares y además competía por espacio
// con el resto del encabezado. Un diálogo centrado no tiene ese problema y
// es más difícil de pasar por alto.
//
// Sin esto, el chequeo de versión nueva solo pasa una vez, al registrar el
// service worker. Entrando por una URL (iOS Safari, o Chrome sin instalar)
// eso alcanza porque cada apertura es una navegación fresca. Pero una PWA
// instalada en Android queda "resumida" en vez de recargarse al volver a
// abrirla, así que ese chequeo único nunca se repite y quien la dejó
// abierta/en segundo plano por días nunca se entera de que hay versión
// nueva. Por eso acá se fuerza un registration.update() cada una hora Y
// cada vez que la app vuelve a primer plano (visibilitychange): lo segundo
// es lo que de verdad importa en el celular, porque un setInterval solo
// puede quedar pausado por el sistema mientras la app está en segundo
// plano, pero volver a foreground sí dispara el evento.
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

export function UpdateToast() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return

      const checkForUpdate = () => {
        registration.update().catch(() => {})
      }

      // onRegisteredSW lo llama vite-plugin-pwa una sola vez al registrar el
      // service worker (no es un hook de React, así que no hay forma de
      // "desregistrar" esto al desmontar) — pero UpdateToast vive toda la
      // vida de la app (se monta una sola vez en App.tsx), así que dejar el
      // interval y el listener corriendo para siempre es justo lo que hace
      // falta acá, no una fuga.
      window.setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL_MS)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate()
      })
    },
  })
  const [dismissed, setDismissed] = useState(false)

  return (
    <ConfirmDialog
      open={needRefresh && !dismissed}
      title="Hay una versión nueva de la app"
      message="Actualizá para tener las últimas mejoras. Si estás en medio de un partido, podés hacerlo más tarde."
      confirmLabel="Actualizar"
      cancelLabel="Después"
      onConfirm={() => updateServiceWorker(true)}
      onCancel={() => setDismissed(true)}
    />
  )
}
