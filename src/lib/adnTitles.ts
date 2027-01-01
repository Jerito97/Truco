import type { AdnTitle } from '../../api/_lib/adnTitles'
import { GENES, type Adn } from './adn'
import { GENE_PHRASES, type Phrase } from './adnPhrases'
import { joinNames } from './joinNames'

const TITLES: Record<AdnTitle['id'], { title: string; color: string }> = {
  ...GENES,
  imbatible: { title: 'Imbatible', color: '#f0cb62' },
  primero: { title: 'Número uno', color: '#f0cb62' },
  racha: { title: 'Racha de fuego', color: '#f08a3c' },
  yunta: { title: 'Yunta brava', color: '#6fc49a' },
  hueso: { title: 'Hueso duro', color: '#f5e8cc' },
  infaltable: { title: 'Infaltable', color: '#6fb1f5' },
  maraton: { title: 'Maratón', color: '#ef6a5a' },
}

export interface TitleView {
  title: string
  color: string
  // Por qué le tocó.
  reasons: Phrase[]
}

// Sin el título del grupo (no cargó), va el del porcentaje más alto.
export function titleView(given: AdnTitle | null, adn: Pick<Adn, 'top'>, name: string): TitleView {
  if (!given) return { title: GENES[adn.top].title, color: GENES[adn.top].color, reasons: GENE_PHRASES[adn.top](name) }
  const { title, color } = TITLES[given.id]
  return { title, color, reasons: [reason(given)] }
}

// 100 → "1 h 40"
function durationText(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} minutos`
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`
}

export function reason(t: AdnTitle): Phrase {
  switch (t.id) {
    case 'imbatible':
      return [`Jugaste ${t.played} y ganaste los ${t.played} en ${t.year}.`, `Jugó ${t.played} y ganó los ${t.played} en ${t.year}.`]
    case 'primero': {
      const years = joinNames(t.years.map(String))
      return [`Terminaste 1° en ${years}.`, `Terminó 1° en ${years}.`]
    }
    case 'remontada':
      return t.count === 1
        ? [`Diste vuelta un partido que perdías por ${t.most}.`, `Dio vuelta un partido que perdía por ${t.most}.`]
        : [`Diste vuelta ${t.count} partidos. En uno perdías por ${t.most}.`, `Dio vuelta ${t.count} partidos. En uno perdía por ${t.most}.`]
    case 'batacazo':
      return [`Ganaste ${t.count} veces contra un equipo con más Elo.`, `Ganó ${t.count} veces contra un equipo con más Elo.`]
    case 'final':
      return [`Ganaste ${t.count} partidos por 3 puntos o menos.`, `Ganó ${t.count} partidos por 3 puntos o menos.`]
    case 'paliza':
      return [`En ${t.count} de tus triunfos, el rival no pasó de 15.`, `En ${t.count} de sus triunfos, el rival no pasó de 15.`]
    case 'racha':
      return [`Ganaste ${t.count} al hilo.`, `Ganó ${t.count} al hilo.`]
    case 'mano':
      return [`Ganaste el pica-pica en ${t.won} de ${t.played} partidos.`, `Ganó el pica-pica en ${t.won} de ${t.played} partidos.`]
    case 'yunta':
      return t.won === t.played
        ? [`Con ${t.partner} ganaste los ${t.played} que jugaron.`, `Con ${t.partner} ganó los ${t.played} que jugaron.`]
        : [`Con ${t.partner} ganaste ${t.won} de ${t.played}.`, `Con ${t.partner} ganó ${t.won} de ${t.played}.`]
    case 'hueso': {
      const points = t.margin === 1 ? '1 punto' : `${t.margin} puntos`
      return [`Cuando perdés, es por ${points} en promedio.`, `Cuando pierde, es por ${points} en promedio.`]
    }
    case 'infaltable':
      // En un grupo grande nadie juega la mitad: ahí lo que dice algo es el promedio.
      if (t.played * 2 < t.of) return [`Jugaste ${t.played} partidos, más que el promedio del grupo.`, `Jugó ${t.played} partidos, más que el promedio del grupo.`]
      return t.played === t.of
        ? [`Jugaste los ${t.of} partidos del grupo.`, `Jugó los ${t.of} partidos del grupo.`]
        : [`Jugaste ${t.played} de los ${t.of} partidos del grupo.`, `Jugó ${t.played} de los ${t.of} partidos del grupo.`]
    case 'maraton':
      return [`Tus partidos duran ${durationText(t.minutes)} en promedio.`, `Sus partidos duran ${durationText(t.minutes)} en promedio.`]
    case 'mesa':
      return [`Jugaste ${t.played} partidos con ${t.people} personas distintas.`, `Jugó ${t.played} partidos con ${t.people} personas distintas.`]
  }
}
