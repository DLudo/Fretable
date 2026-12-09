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
  /** Part des pièces versée (initiation : la moitié), déjà appliquée à chaque ligne ; absente si entière. */
  share?: number
  /**
   * Butin déjà remporté : victoire sur un gardien ou un boss déjà vaincu.
   * Son score se convertit comme ailleurs, mais ni ses étoiles ni la prime
   * du gardien ne paient plus rien. Absent sinon.
   */
  claimed?: true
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

/** Gains d'une partie, avant d'être convertis en pièces. */
export interface CoinGains {
  score: number
  stars: number
  /** Prime de gardien (0 sans elle). */
  guardian?: number
  /** Multiplicateur des pièces du score (répit). */
  multiplier?: number
  /** Part des pièces versée, entre 0 et 1 (initiation : `COIN_RULES.initiationShare`). */
  share?: number
  /**
   * Victoire sur un gardien ou un boss déjà vaincu au départ de la partie :
   * son butin est déjà remporté, seules les pièces du score sont versées
   * (voir `CoinReward.claimed`).
   */
  claimed?: boolean
}

/**
 * Pièces d'une partie terminée : son score converti, plus la prime de ses
 * étoiles et, s'il y a lieu, celle d'un gardien. Une défaite vaut zéro
 * étoile : seul son score est converti. Une part (`share`) réduit chaque ligne,
 * arrondie à la pièce inférieure, pour que le détail affiché reste juste.
 * Un gardien ou un boss déjà vaincu (`claimed`) ne verse plus que son score
 * converti, sans prime : rejoués, les niveaux dépassés ne deviennent pas une
 * mine de pièces.
 */
export function coinReward(
  { score, stars, guardian = 0, multiplier = 1, share = 1, claimed = false }: CoinGains,
  rules: CoinRules = COIN_RULES,
): CoinReward {
  const factor = Math.max(1, Math.floor(multiplier))
  const part = Math.min(1, Math.max(0, share))
  const scaled = (coins: number) => Math.floor(coins * part)
  const fromScore = scaled(coinsForScore(score, rules) * factor)
  const completion = claimed ? 0 : scaled(completionCoins(stars, rules))
  const prime = claimed ? 0 : scaled(Math.max(0, Math.floor(guardian)))
  return {
    fromScore,
    ...(factor > 1 ? { scoreMultiplier: factor } : {}),
    completion,
    stars: completion > 0 ? stars : 0,
    ...(prime > 0 ? { guardian: prime } : {}),
    ...(part < 1 ? { share: part } : {}),
    ...(claimed ? { claimed: true as const } : {}),
    total: fromScore + completion + prime,
  }
}
