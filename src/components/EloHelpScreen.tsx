import { ScreenHeader } from './ScreenHeader'
import { useScrollToTop } from '../state/useScrollToTop'

const cardStyle = { borderColor: 'rgba(203, 170, 106, 0.25)', backgroundColor: 'rgba(203, 170, 106, 0.04)' }

function Section({ title, children }: { title: string; children: string }) {
  return (
    <div className="rounded-2xl border p-4" style={cardStyle}>
      <h3 className="font-poster text-base mb-1.5" style={{ color: 'var(--color-ember-500)' }}>
        {title}
      </h3>
      <p className="text-sm opacity-80 leading-relaxed">{children}</p>
    </div>
  )
}

export function EloHelpScreen({ onBack }: { onBack: () => void }) {
  useScrollToTop()
  return (
    <div className="screen-fill flex flex-col gap-4">
      <ScreenHeader title="¿Cómo funciona el Elo?" onBack={onBack} />

      <div className="flex-1 flex flex-col gap-3 min-h-0 overflow-y-auto pb-4">
        <Section title="¿Qué es?">
          Un número que va subiendo o bajando según contra quién jugaste y si ganaste o perdiste — no solo cuántos
          partidos ganaste en total. Todos arrancan en 1000.
        </Section>

        <Section title="Importa contra quién jugaste">
          Ganarle a un equipo con más Elo que el tuyo te suma más que ganarle a uno con menos. Y al revés: perder
          contra alguien con menos Elo te resta más que perder contra alguien con más.
        </Section>

        <Section title="El pica-pica también cuenta, aparte">
          Tu duelo contra tu rival directo de pica-pica mueve tu Elo un poco más, además de lo que ya movió el
          resultado del partido en equipo. Si no jugaron pica-pica, el resultado en equipo pesa un poquito más para
          compensar. Y no es lo mismo ganarlo justito que por goleada: cuanta más diferencia de puntos le sacaste a
          tu rival, más sube (o, si perdiste por mucho, más baja).
        </Section>

        <Section title="Los primeros partidos pesan más">
          Mientras estás "en calibración" (menos de 10 partidos jugados), tu Elo se mueve más fuerte en cada
          partido, para encontrar tu nivel rápido. Después se mueve más despacio.
        </Section>

        <Section title="Un ejemplo">
          Arrancás en 1000. Jugás contra un equipo con más Elo que el tuyo y ganás: subís bastante, por ejemplo
          +18. Si en ese mismo partido también le ganaste cómodo a tu rival de pica-pica (por varios puntos de
          diferencia, no apenas), subís bastante más por eso aparte, por ejemplo +12 en vez de +8. Ese partido
          terminaste en 1030.
        </Section>

        <Section title="Los tiers">
          Tu tier (de 1 a 5, que se ve en el Ranking) sale directo de tu Elo actual: cuanto más alto el Elo, mejor
          el tier.
        </Section>
      </div>
    </div>
  )
}
