// Voluta de filete porteño (rojo con realce dorado) con un banderín
// celeste-blanco-celeste de cada lado y el sol de mayo en el medio.
// Puramente decorativo — pointer-events-none para no robar ningún toque.
export function FileteFlourish({ className = 'w-40 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 500 70" className={`pointer-events-none ${className}`} aria-hidden="true">
      <defs>
        <g id="filete-scroll-half">
          <path
            d="M250,30 C 225,15 200,14 185,22 C 172,29 174,40 185,40 C 194,40 196,31 188,28 C 170,22 145,24 128,34 C 110,45 85,42 72,30 C 62,21 68,10 80,10 C 90,10 95,18 88,22"
            fill="none"
            stroke="var(--color-rojo-600)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M250,30 C 225,15 200,14 185,22 C 172,29 174,40 185,40 C 194,40 196,31 188,28 C 170,22 145,24 128,34 C 110,45 85,42 72,30 C 62,21 68,10 80,10 C 90,10 95,18 88,22"
            fill="none"
            stroke="var(--color-ember-500)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
        <g id="filete-ribbon">
          <path d="M0,0 L26,6 L18,13 L26,20 L0,26 Z" fill="#75aadb" stroke="#4a85c2" strokeWidth="0.75" />
          <path d="M0,8.5 L26,6 L18,13 L26,20 L0,17.5 Z" fill="#ffffff" />
        </g>
      </defs>

      <use href="#filete-scroll-half" />
      <use href="#filete-scroll-half" transform="translate(500,0) scale(-1,1)" />

      <use href="#filete-ribbon" transform="translate(190,17) rotate(-6)" />
      <use href="#filete-ribbon" transform="translate(310,17) scale(-1,1) rotate(-6)" />

      <g transform="translate(250,30)">
        <g fill="var(--color-ember-500)">
          {Array.from({ length: 12 }).map((_, i) => (
            <polygon key={i} points="0,-13 3,-6 -3,-6" transform={`rotate(${i * 30})`} />
          ))}
        </g>
        <circle r="7" fill="var(--color-wood-950)" stroke="var(--color-rojo-600)" strokeWidth="2" />
      </g>
    </svg>
  )
}
