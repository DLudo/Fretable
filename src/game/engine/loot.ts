import { ITEM_RULES, LOOT_RULES } from '@/game/config'
import type { ConsumableId } from '@/game/items/catalog'
import type { LevelConfig } from '@/game/levels/levels'
import { pick, type Random } from './challenge'
import type { GuessResult, Perks } from './types'

const TWO_MINUTES_MS = 120_000

/** Consommables déjà apparus sur cette partie (trouvés ou manqués). */
export function lootSpawned(results: readonly Pick<GuessResult, 'challenge'>[]): number {
  return results.reduce((count, result) => count + (result.challenge.loot ? 1 : 0), 0)
}

/**
 * Plan du butin d'une partie : pour chaque consommable à croiser, le nombre de
 * notes trouvées à partir duquel il peut paraître (croissant). Leur nombre se
 * tire entre les bornes de `LOOT_RULES.perTwoMinutes`, ramenées à la durée de
 * la partie (au moins un, jamais plus de `maxPerGame`) ; leurs places se
 * répartissent au hasard, une par tranche égale de la partie.
 */
export function planLoot(
  level: Pick<LevelConfig, 'durationMs' | 'targetCount'>,
  random: Random,
): number[] {
  const scale = level.durationMs / TWO_MINUTES_MS
  const { min, max } = LOOT_RULES.perTwoMinutes
  const low = Math.max(1, Math.round(min * scale))
  const high = Math.max(low, Math.round(max * scale))
  // Une partie trop courte n'a pas de quoi loger tout le butin (la dernière note n'en porte pas).
  const room = Math.max(0, level.targetCount - 1)
  const count = Math.min(LOOT_RULES.maxPerGame, room, low + Math.floor(random() * (high - low + 1)))
  const slice = room / Math.max(1, count)
  return Array.from({ length: count }, (_, i) => Math.floor((i + random()) * slice))
}

/**
 * Consommables qui changeraient encore quelque chose s'ils tombaient : ceux de
 * la réserve du butin dont l'effet n'agit pas déjà sur la partie.
 */
export function lootCandidates(perks: Perks, revived: boolean): ConsumableId[] {
  return perks.loot.pool.filter((id) => {
    switch (id) {
      case 'lamps':
        return perks.scoreFactor === 1
      case 'partition':
        return perks.partition.length === 0 && perks.loot.partition.length > 0
      case 'pick':
        return !perks.revive && !revived
      case 'strings':
        // Une fois armées, elles ne retombent plus : elles n'agissent qu'une fois par partie.
        return perks.loot.revealMs > 0 && perks.revealMs === 0
      case 'beer':
        return perks.triadChance === 1
      case 'echo':
        return !perks.echo
    }
  })
}

/**
 * Butin de la prochaine note ordinaire : le consommable suivant du plan, s'il
 * est dû (assez de notes trouvées), tiré parmi ceux qui agiraient encore.
 */
export function rollLoot(
  plan: readonly number[],
  spawned: number,
  correctCount: number,
  candidates: readonly ConsumableId[],
  random: Random,
): ConsumableId | null {
  if (spawned >= LOOT_RULES.maxPerGame || candidates.length === 0) return null
  const due = plan[spawned]
  if (due === undefined || correctCount < due) return null
  return pick(candidates, random)
}

/**
 * Applique un consommable remporté, sur-le-champ et pour le reste de la
 * partie. Les cordes neuves s'arment : elles se déclencheront au premier
 * danger, aussitôt si la partie y est déjà (voir `revealStrings`).
 */
export function applyLoot(perks: Perks, id: ConsumableId): Perks {
  switch (id) {
    case 'lamps':
      return { ...perks, scoreFactor: ITEM_RULES.lamps.scoreMultiplier }
    case 'partition':
      return { ...perks, partition: perks.loot.partition }
    case 'pick':
      return { ...perks, revive: true }
    case 'strings':
      return { ...perks, revealMs: perks.loot.revealMs }
    case 'beer':
      return { ...perks, triadChance: ITEM_RULES.beer.triadChanceMultiplier }
    case 'echo':
      return { ...perks, echo: true }
  }
}
