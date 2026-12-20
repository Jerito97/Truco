import { Component, type ReactNode } from 'react'

// Red de contención de último recurso: sin esto, cualquier excepción no
// atrapada en el árbol de React (ej. el caso real que motivó esto — quedar
// parado en un grupo que un super admin acaba de borrar) hace que React
// desmonte todo y deje una pantalla en blanco, que sobre el fondo oscuro de
// la app se ve directamente negra, sin ninguna pista de qué pasó ni cómo
// seguir. Esto no soluciona la causa (eso se arregla en el lugar donde
// ocurre), solo evita que cualquier bug futuro se sienta como "la app murió".
export class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div className="screen-fill flex flex-col items-center justify-center gap-5 px-6 text-center">
        <p className="font-poster text-2xl" style={{ color: 'var(--color-paper-50)' }}>
          Algo salió mal
        </p>
        <p className="text-sm opacity-70" style={{ color: 'var(--color-paper-100)' }}>
          Probá recargar la app. Si seguís en medio de un partido, lo que ya quedó guardado no se pierde.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="py-3 px-8 rounded-xl font-poster text-lg tracking-[0.1em] uppercase border-2"
          style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'var(--color-rojo-600)', color: 'var(--color-paper-50)' }}
        >
          Recargar
        </button>
      </div>
    )
  }
}
