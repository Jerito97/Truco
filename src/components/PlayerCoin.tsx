// La inicial del jugador en una moneda dorada: el "avatar" grande de los
// perfiles (el propio y el de los demás).
export function PlayerCoin({ name }: { name: string }) {
  return (
    <div className="btn-oro w-16 h-16 rounded-full flex items-center justify-center shrink-0" aria-hidden="true">
      <span className="font-poster text-[30px] leading-none" style={{ textShadow: 'none', letterSpacing: 0 }}>
        {[...name.trim()][0]?.toUpperCase() ?? '?'}
      </span>
    </div>
  )
}
