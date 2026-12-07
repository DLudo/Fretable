import { HIT_TIER_THRESHOLDS, type HitTier, type ImpactTuning } from '@/effects/impact'

/** Temps de réaction représentatif de chaque palier, pour jouer un essai. */
export const TIER_SAMPLE_REACTION_MS: Record<HitTier, number> = {
  spark: HIT_TIER_THRESHOLDS.slash + 1000,
  slash: (HIT_TIER_THRESHOLDS.nova + HIT_TIER_THRESHOLDS.slash) / 2,
  nova: (HIT_TIER_THRESHOLDS.surge + HIT_TIER_THRESHOLDS.nova) / 2,
  surge: HIT_TIER_THRESHOLDS.surge - 150,
}

/** Réglages au format du code, prêts à coller dans `config.ts`. */
export function tuningAsCode(tuning: ImpactTuning, fps = 0): string {
  const body = JSON.stringify(tuning, null, 2).replace(/"([a-zA-Z]+)":/g, '$1:')
  return (
    `export const DEFAULT_IMPACT_TUNING: ImpactTuning = ${body.replace(/"/g, "'")}\n\n` +
    `export const DEFAULT_IMPACT_FPS = ${fps}\n`
  )
}
