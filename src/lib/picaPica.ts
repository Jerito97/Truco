import type { ActiveMatch, PicaPicaDuelResult, PicaPicaRoundResult } from '../types'

// La ronda que se está jugando, con el nombre de cada uno al lado de sus puntos.
export function currentPicaPicaRound(match: Pick<ActiveMatch, 'pairings' | 'picaPicaDuels'>): PicaPicaRoundResult {
  return {
    duels: match.pairings.map((p, i) => ({
      aId: p.teamAPlayerId,
      bId: p.teamBPlayerId,
      aName: p.teamAPlayerName,
      bName: p.teamBPlayerName,
      scoreA: match.picaPicaDuels[i]?.scoreA ?? 0,
      scoreB: match.picaPicaDuels[i]?.scoreB ?? 0,
    })),
  }
}

// Cuánto va cada mano a mano en este momento: las rondas cerradas más la que
// se está jugando. Lista vacía si todavía no hubo pica-pica.
export function livePicaPicaDuels(
  match: Pick<ActiveMatch, 'pairings' | 'picaPicaDuels' | 'picaPicaRoundsHistory' | 'inPicaPica'>,
): PicaPicaDuelResult[] {
  const rounds = match.inPicaPica
    ? [...match.picaPicaRoundsHistory, currentPicaPicaRound(match)]
    : match.picaPicaRoundsHistory
  return aggregatePicaPicaRounds(rounds)
}

// Un partido puede tener varias rondas de pica-pica, pero las parejas de
// jugadores (quién enfrenta a quién) no cambian dentro del mismo partido, así
// que el mismo índice de duelo siempre corresponde a la misma pareja: alcanza
// con sumar por índice en vez de reagrupar por nombre.
export function aggregatePicaPicaRounds(rounds: PicaPicaRoundResult[]): PicaPicaDuelResult[] {
  const totals: PicaPicaDuelResult[] = []
  for (const round of rounds) {
    round.duels.forEach((d, i) => {
      const existing = totals[i]
      if (existing) {
        existing.scoreA += d.scoreA
        existing.scoreB += d.scoreB
      } else {
        totals[i] = { ...d }
      }
    })
  }
  return totals
}
