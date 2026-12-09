import type { BossPerks } from '@/game/boss/types'
import { HERO_RULES } from '@/game/config'
import type { Perks } from '@/game/engine/types'
import { maxAverageReactionMs, type LevelConfig } from '@/game/levels/levels'
import { boardPositions, partitionPositions, summarize, type FretboardStats } from '@/game/stats'
import { actsOnBoss, type HeroId } from './catalog'

/**
 * Ce que le héros apporte à une partie classique, figé à son départ : son
 * identité (le moteur en tire ses règles, voir `HERO_RULES`), ses cases
 * fragiles (dans le périmètre du niveau, cases jamais jouées comprises) et son
 * anneau.
 */
export function heroPerksFor(
  hero: HeroId,
  level: LevelConfig,
  stats: FretboardStats,
  random: () => number = Math.random,
): Pick<Perks, 'hero' | 'heroFocus' | 'ringMs'> {
  const board = boardPositions([level])
  switch (hero) {
    case 'hope-smasher':
      return {
        hero,
        heroFocus: partitionPositions(stats, board, HERO_RULES.hopeSmasher.notes, random),
        ringMs: null,
      }
    case 'nightmares-bearer':
      return {
        hero,
        heroFocus: partitionPositions(stats, board, HERO_RULES.nightmaresBearer.notes, random),
        ringMs: null,
      }
    case 'malignant-monstrosity':
      return { hero, heroFocus: [], ringMs: HERO_RULES.malignantMonstrosity.ringMs }
    case 'mentor-of-satan': {
      const rules = HERO_RULES.mentorOfSatan
      // Temps moyen du joueur sur les dernières parties ; à défaut, l'allure visée du niveau.
      const average = summarize(stats, board).averageMs ?? maxAverageReactionMs(level)
      return {
        hero,
        heroFocus: partitionPositions(stats, board, rules.notes, random),
        ringMs: Math.max(rules.minRingMs, Math.round(average * rules.ringShare)),
      }
    }
    default:
      return { hero, heroFocus: [], ringMs: null }
  }
}

/**
 * Ce que le héros apporte à un combat de boss, figé à son départ : son
 * identité s'il y agit (`BOSS_HEROES` ; `none` sinon), et ses cases fragiles
 * sur le manche du boss (`level`), cases jamais jouées comprises.
 */
export function bossHeroPerksFor(
  hero: HeroId,
  level: LevelConfig,
  stats: FretboardStats,
  random: () => number = Math.random,
): Pick<BossPerks, 'hero' | 'heroFocus'> {
  if (!actsOnBoss(hero)) return { hero: 'none', heroFocus: [] }
  return { hero, heroFocus: heroPerksFor(hero, level, stats, random).heroFocus }
}
