import { Gauge } from 'lucide-react'

import {
  BOSS_SPEED,
  bossSpeedFromRatio,
  bossSpeedToRatio,
  bossTravelAt,
  nudgeBossSpeed,
  setBossSpeed,
  useBossSpeed,
} from '@/game/boss'
import { BOSS_RULES } from '@/game/config'
import { cn } from '@/lib/utils'

/** Finesse de la course du curseur (positions de 0 à `SLIDER_STEPS`), comme dans les réglages. */
const SLIDER_STEPS = 1000

const seconds = (ms: number) =>
  `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`

/**
 * Vitesse des notes du boss pour l'essai en jeu : le réglage même du panneau
 * de réglages (partagé avec le jeu), sur la même course inégale, 100 % au
 * centre. Un clic sur la valeur la ramène à l'allure de référence.
 */
export function BossSpeedControl({ className }: { className?: string }) {
  const { percent } = useBossSpeed()
  const isDefault = percent === BOSS_SPEED.default
  const travel = seconds(bossTravelAt(BOSS_RULES.travelMs, percent))
  return (
    <div
      data-slot="editor-boss-speed"
      className={cn('flex items-center gap-1.5 text-xs text-muted-foreground', className)}
      title={`Vitesse des notes du boss pendant l’essai, partagée avec les réglages du jeu : une note met ${travel} à monter jusqu’à sa cible (${seconds(BOSS_RULES.travelMs)} à 100 %).`}
    >
      <Gauge className="size-4" aria-hidden />
      <input
        type="range"
        aria-label="Vitesse des notes du boss"
        aria-valuetext={`${percent} %`}
        min={0}
        max={SLIDER_STEPS}
        step={1}
        value={Math.round(bossSpeedToRatio(percent) * SLIDER_STEPS)}
        onChange={(event) =>
          setBossSpeed(bossSpeedFromRatio(Number(event.target.value) / SLIDER_STEPS))
        }
        onKeyDown={(event) => {
          const delta = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]
          if (!delta) return
          event.preventDefault()
          setBossSpeed(nudgeBossSpeed(percent, delta > 0 ? 1 : -1))
        }}
        onPointerUp={(event) => event.currentTarget.blur()}
        className="w-20 accent-foreground xl:w-28"
      />
      <button
        type="button"
        data-slot="editor-boss-speed-value"
        disabled={isDefault}
        aria-label={isDefault ? `${percent} %` : `${percent} %, revenir à 100 %`}
        onClick={(event) => {
          event.currentTarget.blur()
          setBossSpeed(BOSS_SPEED.default)
        }}
        className={cn(
          'w-12 rounded px-1 py-0.5 text-right font-mono tabular-nums',
          isDefault ? 'text-muted-foreground' : 'text-foreground enabled:hover:bg-muted',
        )}
      >
        {percent} %
      </button>
    </div>
  )
}
