// En qué puesto terminó alguien cada temporada cerrada (?podiums=1 de
// /api/leaderboard). Solo el podio: del cuarto para abajo no se cuenta.

export interface Podium {
  year: number
  of: number
  top: { userId: string; name: string; elo: number }[]
}

export interface SeasonPlace {
  podium: Podium
  place: number
}

// Del mejor puesto al peor; entre iguales, primero la temporada más nueva. El
// último de la tabla no está "en el podio", por más que sean tres.
export function seasonPlaces(podiums: Podium[], userId: string): SeasonPlace[] {
  return podiums
    .map((podium) => ({ podium, place: podium.top.findIndex((p) => p.userId === userId) + 1 }))
    .filter(({ podium, place }) => place > 0 && place < podium.of)
    .sort((a, b) => a.place - b.place || b.podium.year - a.podium.year)
}

// Los años en los que salió primero, del más viejo al más nuevo.
export function firstPlaceYears(places: SeasonPlace[]): number[] {
  return places
    .filter((p) => p.place === 1)
    .map((p) => p.podium.year)
    .sort((a, b) => a - b)
}
