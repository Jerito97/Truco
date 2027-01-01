import type { GeneId } from '../../api/_lib/matchGenes'

// Las frases del ADN. Cada una viene para el dueño ("vos") y para los demás;
// si es igual para los dos, va una sola. Cada persona cae siempre en la misma
// mientras no cambien sus números: se elige con su id, no al azar.
// Ninguna puede suponer el género de nadie: la app no lo sabe.
export type Phrase = string | [self: string, other: string]

export function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  // Mezcla final: sin esto, dos ids parecidos caen casi siempre en la misma.
  h ^= h >>> 15
  h = Math.imul(h, 2246822507)
  h ^= h >>> 13
  return h >>> 0
}

// `slot` es la pantalla: así no le tocan a alguien todas "las primeras".
export function pickPhrase(list: Phrase[], seed: string, slot: string, self: boolean): string {
  const phrase = list[hash(`${slot}:${seed}`) % list.length]
  return typeof phrase === 'string' ? phrase : phrase[self ? 0 : 1]
}

// ---------- Dupla ----------

export function partnerPhrases(won: number, played: number): Phrase[] {
  if (won === played) return ['Invictos. Que nadie los separe.', 'Todavía no saben lo que es perder.', 'Perfecto hasta acá. No lo digan en voz alta.']
  if (won / played >= 0.7)
    return ['Ya ni se hacen señas: se miran.', 'Que nadie los separe.', 'Deberían cobrar entrada.', 'Cuando coinciden, el resto suspira.']
  return ['No siempre sale, pero se entienden.', 'Más que una dupla, una sociedad.', 'Discuten, pero ganan.', 'Cuando coinciden, algo pasa.']
}

// ---------- Primer partido ----------

export function firstPhrases(won: boolean): Phrase[] {
  return won
    ? ['Parecía fácil.', 'Así cualquiera se engancha.', 'Un debut para encuadrar.', 'Después vinieron los otros.']
    : [['Igual volviste.', 'Igual volvió.'], 'Alguna vez había que aprender.', 'De algo hay que arrancar.', 'El debut se perdona.']
}

// ---------- Cómo gana y cómo pierde ----------

// Con el promedio de puntos del que pierde, casi todos caen cerca de 20.
export function winPhrases(theirs: number): Phrase[] {
  if (theirs <= 18) return [['Cuando ganás, sobra.', 'Cuando gana, sobra.'], 'Sin despeinarse.', 'Con tiempo para otro mate.']
  if (theirs <= 22) return ['Sin sobresaltos.', 'Lo justo para dormir en paz.', 'Con margen, pero sin humillar.']
  return ['Con el corazón en la boca.', 'Siempre sufriendo.', 'Fácil, nunca.']
}

export function losePhrases(mine: number): Phrase[] {
  if (mine <= 18) return ['Cuando no sale, no sale.', 'Mejor pasar al próximo.', 'De esas noches hay que olvidarse rápido.']
  if (mine <= 21) return ['Se pelea, pero no alcanza.', 'Con dignidad.', 'Faltó un ancho.']
  return [['Vendés cara la derrota.', 'Vende cara la derrota.'], 'De regalo, nunca.', ['Hay que transpirar para ganarte.', 'Hay que transpirar para ganarle.']]
}

// ---------- Cliente y pesadilla ----------

export function victimPhrases(won: number, played: number): Phrase[] {
  if (won / played >= 0.8)
    return [
      'Más que un partido, un trámite.',
      ['Ya lo tendrías que declarar como ingreso.', 'Ya lo tendría que declarar como ingreso.'],
      ['Lo menos que podés hacer es invitarle algo.', 'Lo menos que puede hacer es invitarle algo.'],
      'Y del otro lado todavía piden revancha.',
    ]
  return ['Igual siempre pide revancha.', 'Del otro lado dicen que es suerte.', 'Ganancia chica, pero constante.', 'No es paliza, es costumbre.']
}

export function nemesisPhrases(lost: number, played: number): Phrase[] {
  if (lost / played >= 0.8)
    return [
      ['Ya te tendría que cobrar alquiler.', 'Ya le tendría que cobrar alquiler.'],
      'Ni con el ancho de espada.',
      ['La próxima, pedí estar en su equipo.', 'La próxima, que pida estar en su equipo.'],
      'Mejor cambiar de tema.',
    ]
  if (lost / played >= 0.6)
    return [
      'De esto mejor no hablar.',
      'Un tema para charlar en terapia.',
      ['Te tiene la mano sacada.', 'Le tiene la mano sacada.'],
      'Hay noches que es mejor quedarse en casa.',
    ]
  return [['Todavía estás a tiempo.', 'Todavía está a tiempo.'], 'Se arregla con una buena noche.', 'Por ahora. Solo por ahora.', 'Le falta poco para ser un clásico.']
}

// ---------- Pica-pica ----------

export function picaPhrases(won: number, lost: number): Phrase[] {
  if (won > lost)
    return [
      ['De a uno, te agrandás.', 'De a uno, se agranda.'],
      ['Cara a cara, cobrás.', 'Cara a cara, cobra.'],
      ['Sin nadie que te haga señas, mejor.', 'Sin nadie que le haga señas, mejor.'],
      ['Ahí no te hace falta nadie.', 'Ahí no le hace falta nadie.'],
    ]
  if (won === lost) return ['Ni para un lado ni para el otro.', 'Más parejo, imposible.', 'Una moneda al aire.']
  return [
    ['Por suerte tenés equipo.', 'Por suerte tiene equipo.'],
    ['Lo tuyo es jugar en equipo.', 'Lo suyo es jugar en equipo.'],
    ['Ahí extrañás las señas.', 'Ahí extraña las señas.'],
    'Del pica-pica se habla poco.',
  ]
}

// ---------- Remontada ----------

export const COMEBACK_PHRASES: Phrase[] = [
  ['El partido que todavía contás', 'El partido que todavía cuenta'],
  'El que ya daban por perdido',
  'Cuando ya estaban juntando los fósforos',
  'El que nadie vio venir',
]

// ---------- Primer puesto ----------

export const FIRST_PLACE_PHRASES: Phrase[] = ['Que lo vengan a buscar.', 'El resto, a mirar desde abajo.', 'Y que conste en actas.']

// ---------- Título ----------

export const VERDICT_PHRASES: ((played: number, name: string) => Phrase)[] = [
  (played, name) => [`Después de ${played} partidos, queda claro quién sos`, `Después de ${played} partidos, queda claro quién es ${name}`],
  (played, name) => [`${played} partidos después, la mesa decidió: sos`, `${played} partidos después, la mesa decidió: ${name} es`],
  (_, name) => ['Si tu juego tuviera nombre, sería', `Si el juego de ${name} tuviera nombre, sería`],
]

export const GENE_PHRASES: Record<GeneId, (name: string) => Phrase[]> = {
  remontada: () => [
    ['Cuando los demás ya cuentan los puntos, recién ahí empezás a jugar.', 'Cuando los demás ya cuentan los puntos, recién ahí empieza a jugar.'],
    ['Ir perdiendo te sienta bien.', 'Ir perdiendo le sienta bien.'],
    ['Hasta que no llegan a 30, no te ganaron.', 'Hasta que no llegan a 30, no le ganaron.'],
  ],
  batacazo: () => [
    ['Cuanto mejor es el equipo de enfrente, mejor jugás.', 'Cuanto mejor es el equipo de enfrente, mejor juega.'],
    ['El ranking no te asusta.', 'El ranking no le asusta.'],
    ['Nadie apuesta por vos. Mejor así.', 'Nadie apuesta a su favor. Mejor así.'],
  ],
  final: () => [
    ['Con el partido ahí nomás, no te tiembla la mano.', 'Con el partido ahí nomás, no le tiembla la mano.'],
    ['Ganás por poco, pero ganás.', 'Gana por poco, pero gana.'],
    ['Si no hay sufrimiento, no te divierte.', 'Si no hay sufrimiento, no le divierte.'],
  ],
  paliza: () => [
    ['Vos no ganás: pasás por arriba.', 'No gana: pasa por arriba.'],
    ['Cuando te sale, no queda nada en pie.', 'Cuando le sale, no queda nada en pie.'],
    ['Tus rivales ni llegan a las buenas.', 'Sus rivales ni llegan a las buenas.'],
  ],
  mano: () => [
    ['De a uno no te gana nadie. Bueno, casi nadie.', 'De a uno no le gana nadie. Bueno, casi nadie.'],
    ['El equipo ayuda, pero vos te arreglás.', 'El equipo ayuda, pero se arregla.'],
    ['Cuando toca cara a cara, no mirás para el costado.', 'Cuando toca cara a cara, no mira para el costado.'],
  ],
  mesa: (name) => [
    ['Ganes o pierdas, sin vos la mesa renguea.', `Gane o pierda, sin ${name} la mesa renguea.`],
    ['El resultado es una excusa: vos venís a jugar.', `El resultado es una excusa: ${name} viene a jugar.`],
    ['Si falta alguien, nunca sos vos.', `Si falta alguien, nunca es ${name}.`],
  ],
}

// ---------- Horas ----------

// La segunda parte de "Son unas 45 horas de truco. …", a partir de los días.
export const DAYS_PHRASES: ((days: string) => string)[] = [
  (days) => `${days} sin levantarse de la mesa.`,
  (days) => `${days} diciendo "quiero".`,
  (days) => `${days} entre señas y mentiras.`,
]

export const HOURS_PHRASES: ((hours: number) => string)[] = [
  (hours) => `Como ver ${Math.floor(hours / 1.5)} partidos de fútbol enteros.`,
  (hours) => (hours < 8 ? 'Da para un asado con sobremesa larga.' : `Da para ${Math.floor(hours / 4)} asados con sobremesa.`),
  (hours) => `Como ver ${Math.max(2, Math.floor(hours / 2))} películas al hilo.`,
]
