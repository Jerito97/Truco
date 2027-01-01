import { ScreenHeader } from './ScreenHeader'
import { useScrollToTop } from '../state/useScrollToTop'


function Section({ title, children }: { title: string; children: string }) {
  return (
    <div className="panel rounded-2xl p-4">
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
          partidos ganaste en total. Cada 1° de enero arranca una temporada nueva y todos vuelven a 1000.
        </Section>

        <Section title="Importa contra quién jugaste">
          Ganarle a un equipo con más Elo que el tuyo te suma más que ganarle a uno con menos. Y al revés: perder
          contra alguien con menos Elo te resta más que perder contra alguien con más.
        </Section>

        <Section title="Ganar por mucho suma extra">
          Si ganan y dejan al otro equipo en 15 puntos o menos, cada uno del equipo ganador suma 10 más. Los que
          perdieron no pierden nada extra por eso.
        </Section>

        <Section title="El pica-pica también cuenta, aparte">
          Tu duelo contra tu rival directo de pica-pica mueve tu Elo además de lo que ya movió el resultado del
          partido en equipo. Si le ganás por 7 puntos o más, sumás 4 extra. Cuenta el total de todas las rondas del
          partido, no cada una por separado.
        </Section>

        <Section title="En calibración">
          En tus primeros 5 partidos de la temporada todavía no tenés tier. Tu Elo ya se mueve igual que el de todos:
          ningún partido pesa más que otro por ser de los primeros.
        </Section>

        <Section title="Un ejemplo">
          Arrancás en 1000 y juegan 3 contra 3 contra un equipo parejo. Ganan 30 a 12: +24 por ganar y +10 por
          dejarlos en 15 o menos. Además le ganaste por 8 a tu rival de pica-pica: +8 por ganarle y +4 por la
          diferencia. Ese partido terminaste en 1046.
        </Section>

        <Section title="Los tiers">
          Tu tier (de 1 a 5, que se ve en el Ranking) sale de comparar tu Elo con el del resto del grupo: los de más
          arriba son Tier 1. Por eso puede cambiar aunque no hayas jugado, si se movieron los demás.
        </Section>
      </div>
    </div>
  )
}
