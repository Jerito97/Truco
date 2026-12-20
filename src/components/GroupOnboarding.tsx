import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { OnboardingMode } from '../state/useGroupTutorial'
import { CardsIcon, CrownIcon, ClockIcon, PeopleIcon, ShareIcon, ShieldIcon, TrophyIcon } from './icons'

interface Step {
  icon: ReactNode
  title: string
  body: string
}

function buildAdminSteps(groupName: string, groupEmoji: string | null): Step[] {
  return [
    {
      icon: <span className="text-3xl">{groupEmoji ?? '🎴'}</span>,
      title: `¡${groupName} ya está en marcha!`,
      body: 'Quedaste como admin: podés invitar gente, cargar partidos y manejar todo desde acá.',
    },
    {
      icon: <ShareIcon className="w-7 h-7" style={{ color: 'var(--color-ember-500)' }} />,
      title: 'Invitá a tu grupo',
      body: 'El código que viste recién vale por 7 días. Compartilo por WhatsApp o copialo — se regenera cuando quieras desde el panel de admin.',
    },
    {
      icon: <PeopleIcon className="w-7 h-7" style={{ color: 'var(--color-ember-500)' }} />,
      title: 'Cargá jugadores de una',
      body: 'No hace falta que cada uno se registre solo: al armar un partido podés escribir el nombre de alguien nuevo y se crea en el momento.',
    },
    {
      icon: <ShieldIcon className="w-7 h-7" style={{ color: 'var(--color-ember-500)' }} />,
      title: 'Tu panel de admin',
      body: 'Desde "Más" → "Modo administrador" manejás el grupo: mirá quién está, echá a alguien o editá y borrá partidos si hace falta.',
    },
    {
      icon: <CrownIcon className="w-7 h-7" style={{ color: 'var(--color-ember-500)' }} />,
      title: 'Nombrá a otro admin',
      body: 'Si el día de mañana querés salir del grupo y sos el único admin, no vas a poder sin nombrar antes a alguien más. Mejor hacerlo pronto.',
    },
  ]
}

const MEMBER_STEPS: Step[] = [
  {
    icon: <CardsIcon className="w-7 h-7" style={{ color: 'var(--color-ember-500)' }} />,
    title: 'Cargá un partido',
    body: 'Elegí los equipos y anotá en vivo: a 30, con o sin picas, 1v1, 2v2 o 3v3.',
  },
  {
    icon: <CrownIcon className="w-7 h-7" style={{ color: 'var(--color-ember-500)' }} />,
    title: 'Mirá el ranking',
    body: 'Cada partido mueve tu Elo. Vas a ver cómo estás parado contra todo el grupo.',
  },
  {
    icon: <ClockIcon className="w-7 h-7" style={{ color: 'var(--color-ember-500)' }} />,
    title: 'Repasá el historial',
    body: 'Todos los partidos jugados quedan guardados, con su resultado y su Elo.',
  },
  {
    icon: <TrophyIcon className="w-7 h-7" style={{ color: 'var(--color-ember-500)' }} />,
    title: 'Armá torneos',
    body: 'Eliminación directa o todos contra todos, con hasta 8 equipos.',
  },
]

export function GroupOnboarding({
  mode,
  groupName,
  groupEmoji,
  onFinish,
}: {
  mode: OnboardingMode
  groupName: string
  groupEmoji: string | null
  onFinish: () => void
}) {
  const steps = useMemo(() => {
    const adminSteps = buildAdminSteps(groupName, groupEmoji)
    if (mode === 'admin') return adminSteps
    if (mode === 'member') return MEMBER_STEPS
    return [...adminSteps, ...MEMBER_STEPS]
  }, [mode, groupName, groupEmoji])
  const [i, setI] = useState(0)
  const step = steps[i]
  const isLast = i === steps.length - 1

  return (
    <div className="min-h-full flex flex-col items-center justify-center px-8 text-center relative">
      <button
        type="button"
        onClick={onFinish}
        className="absolute top-4 right-4 text-xs font-bold uppercase tracking-wide opacity-50 underline"
      >
        Omitir
      </button>

      <div
        className="w-16 h-16 rounded-full flex items-center justify-center mb-5 border-2"
        style={{ borderColor: 'var(--color-ember-600)' }}
      >
        {step.icon}
      </div>
      <h2 className="font-poster text-2xl mb-2" style={{ color: 'var(--color-paper-50)' }}>
        {step.title}
      </h2>
      <p className="opacity-70 mb-8 max-w-xs">{step.body}</p>

      <div className="flex items-center gap-1.5 mb-6">
        {steps.map((_, idx) => (
          <span
            key={idx}
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: idx === i ? 'var(--color-ember-500)' : 'rgba(203, 170, 106, 0.25)' }}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={() => (isLast ? onFinish() : setI((v) => v + 1))}
        className="w-full max-w-xs py-3 rounded-xl font-poster text-xl tracking-[0.1em] uppercase border-2"
        style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'var(--color-rojo-600)', color: 'var(--color-paper-50)' }}
      >
        {isLast ? 'Entendido' : 'Siguiente'}
      </button>
    </div>
  )
}
