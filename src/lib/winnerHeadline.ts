import { joinNames } from './joinNames'

// "¡Ganaron Nico, Santi y Tomi!" en vez de "¡Ganó Nosotros!": el nombre del
// equipo casi siempre es "Nosotros"/"Ellos", que mirando un partido viejo (o
// recibiéndolo por WhatsApp) no dice quién ganó.
export function winnerHeadline(teamName: string, playerNames: string[]): string {
  if (playerNames.length === 0) return `¡Ganó ${teamName}!`
  return `¡${playerNames.length === 1 ? 'Ganó' : 'Ganaron'} ${joinNames(playerNames)}!`
}
