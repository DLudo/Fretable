import { COMBO_RULES, SCORING } from '@/game/config'

/**
 * Paliers de l'impact de frappe, du plus sobre au plus spectaculaire. Ils
 * suivent le barème des points : une réponse lente garde un éclat discret, un
 * coup critique déchaîne une explosion d'énergie.
 *
 * - `spark` : lent (3 s et plus) — halo et onde fine, quelques étincelles.
 * - `slash` : correct (moins de 3 s, rythme du combo) — croix tranchante, éclats.
 * - `nova` : rapide (moins de 1 s) — étoile dorée cerclée d'un anneau, orbes.
 * - `surge` : critique (0,5 s ou moins) — déflagration d'énergie cyan, rayons et onde de choc.
 */
export const HIT_TIERS = ['spark', 'slash', 'nova', 'surge'] as const

export type HitTier = (typeof HIT_TIERS)[number]

/** Seuils (ms), alignés sur le barème : critique, puis premier palier, puis réponse « rapide » du combo. */
export const HIT_TIER_THRESHOLDS = {
  surge: SCORING.criticalMs,
  nova: SCORING.tiers[0].belowMs,
  slash: COMBO_RULES.fastReactionMs,
} as const

/** Palier d'impact d'une bonne réponse donnée en `reactionMs` ; `null` sans temps de réaction. */
export function hitTier(reactionMs: number | null): HitTier | null {
  if (reactionMs === null || !Number.isFinite(reactionMs)) return null
  if (reactionMs <= HIT_TIER_THRESHOLDS.surge) return 'surge'
  if (reactionMs < HIT_TIER_THRESHOLDS.nova) return 'nova'
  if (reactionMs < HIT_TIER_THRESHOLDS.slash) return 'slash'
  return 'spark'
}

/** Rang du palier : 0 (`spark`) à 3 (`surge`). */
export function hitTierRank(tier: HitTier): number {
  return HIT_TIERS.indexOf(tier)
}

/** Nom lisible, pour le lab et le débogage. */
export const HIT_TIER_NAMES: Record<HitTier, string> = {
  spark: 'Éclat (lent)',
  slash: 'Croix (correct)',
  nova: 'Nova dorée (rapide)',
  surge: 'Déflagration (critique)',
}
