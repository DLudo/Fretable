import { LOOT_RULES } from '@/game/config'
import { CONSUMABLES, type ConsumableId } from '@/game/items/catalog'
import { pick, type Random } from './challenge'
import type { GuessResult } from './types'

/** Consommables déjà apparus sur cette partie (trouvés ou manqués). */
export function lootSpawned(results: readonly Pick<GuessResult, 'challenge'>[]): number {
  return results.reduce((count, result) => count + (result.challenge.loot ? 1 : 0), 0)
}

/**
 * Tirage du butin d'une note ordinaire : rien le plus souvent, parfois un
 * consommable quelconque ; jamais au-delà du plafond de la partie.
 */
export function rollLoot(random: Random, spawned: number): ConsumableId | null {
  if (spawned >= LOOT_RULES.maxPerGame) return null
  if (random() >= LOOT_RULES.chance) return null
  return pick(CONSUMABLES, random).id
}
