import { COIN_RULES } from '@/game/config'

export type CoinRules = typeof COIN_RULES

/** Pièces gagnées à la fin d'une partie. */
export interface CoinReward {
  /** Conversion du score (1 000 points = 100 pièces), multiplicateur compris. */
  fromScore: number
  /** Multiplicateur des pièces du score (répit) ; absent s'il n'y en a pas. */
  scoreMultiplier?: number
  /** Prime de victoire, selon les étoiles (0 sur une défaite, ou sans étoiles). */
  completion: number
  /** Étoiles qui ont valu la prime (0 sans prime). */
  stars: number
  /** Prime d'un gardien vaincu pour la première fois (voir `GUARDIAN_RULES`) ; absente sinon. */
  guardian?: number
  total: number
}

/** Conversion du score en pièces, arrondie à la pièce inférieure. */
export function coinsForScore(score: number, rules: CoinRules = COIN_RULES): number {
  return Math.floor(Math.max(0, score) / rules.pointsPerCoin)
}

/** Prime de victoire pour `stars` étoiles (bornées à celles du barème). */
export function completionCoins(stars: number, rules: CoinRules = COIN_RULES): number {
  const rank = Math.min(rules.starBonus.length - 1, Math.max(0, Math.floor(stars)))
  return rules.starBonus[rank]
}

/**
 * Pièces d'une partie terminée : son score converti, plus la prime de ses
 * étoiles et, s'il y a lieu, celle d'un gardien. Une défaite vaut zéro
 * étoile : seul son score est converti.
 */
export function coinReward(
  {
    score,
    stars,
    guardian = 0,
    multiplier = 1,
  }: { score: number; stars: number; guardian?: number; multiplier?: number },
  rules: CoinRules = COIN_RULES,
): CoinReward {
  const factor = Math.max(1, Math.floor(multiplier))
  const fromScore = coinsForScore(score, rules) * factor
  const completion = completionCoins(stars, rules)
  const prime = Math.max(0, Math.floor(guardian))
  return {
    fromScore,
    ...(factor > 1 ? { scoreMultiplier: factor } : {}),
    completion,
    stars: completion > 0 ? stars : 0,
    ...(prime > 0 ? { guardian: prime } : {}),
    total: fromScore + completion + prime,
  }
}
