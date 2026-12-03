// Sol de mayo chico, puramente decorativo. pointer-events-none para que
// nunca se coma un toque que tiene que llegar a lo que tiene debajo.
export function SunEmblem({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={`pointer-events-none ${className}`} aria-hidden="true">
      <g fill="var(--color-ember-500)">
        {Array.from({ length: 12 }).map((_, i) => (
          <polygon key={i} points="24,2 27,13 21,13" transform={`rotate(${i * 30} 24 24)`} />
        ))}
      </g>
      <circle cx="24" cy="24" r="11" fill="var(--color-wood-950)" stroke="var(--color-ember-500)" strokeWidth="2" />
    </svg>
  )
}
