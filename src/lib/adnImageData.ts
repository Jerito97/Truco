import { WEEKDAYS, type Adn } from './adn'
import { eloText } from './eloText'

export interface AdnImageData {
  adn: Adn
  title: string
  name: string
  // Los años en los que salió primero.
  firsts: number[]
}

// Los renglones del "Se busca": el que no tiene dato, no sale.
export function wantedRows({ adn }: Pick<AdnImageData, 'adn'>): { label: string; value: string }[] {
  const rows = [
    { label: 'Suele aparecer', value: adn.busyDay !== null && `los ${WEEKDAYS[adn.busyDay]}` },
    { label: 'Cómplice', value: adn.partner?.name },
    { label: 'Víctima preferida', value: adn.victim?.name },
    { label: 'Solo le tiene miedo a', value: adn.nemesis?.name },
  ]
  return rows.filter((r): r is { label: string; value: string } => !!r.value)
}

// Sin un mejor momento de Elo (nunca pasó de 1000), se ofrece otra cosa.
export const wantedReward = ({ adn }: Pick<AdnImageData, 'adn'>) => (adn.peak ? `${eloText(adn.peak.elo)} de Elo` : 'Un asado')

// Lo que dice el sello de la caja: "1°" y abajo esto.
export function sealText(firsts: number[]): string | null {
  if (firsts.length === 0) return null
  return firsts.length === 1 ? `en ${firsts[0]}` : `${firsts.length} veces`
}
