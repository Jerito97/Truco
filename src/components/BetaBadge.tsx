// Para señalizar una feature en construcción (como Kak): no es un
// "chapita" de resultado ni nada que compita visualmente con esos, por eso
// es solo un borde chico en vez de un fondo sólido.
export function BetaBadge() {
  return (
    <span
      className="inline-block px-1.5 py-0.5 rounded-full border text-[9px] font-bold tracking-wide uppercase leading-none shrink-0"
      style={{ borderColor: 'rgba(203, 170, 106, 0.4)', color: 'var(--color-ember-500)', fontFamily: 'var(--font-num)', textShadow: 'none' }}
    >
      Beta
    </span>
  )
}
