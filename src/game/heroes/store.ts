import { bossBeaten, useProgress, type Progress } from '@/game/progress'
import { createStoredState, useStoredState } from '@/lib/stored-state'
import { HEROES, heroInfo, isHeroId, type HeroId, type HeroInfo } from './catalog'

const STORAGE_KEY = 'fretable.hero.v1'

function parse(raw: string | null): HeroId {
  if (!raw) return 'none'
  try {
    const id: unknown = JSON.parse(raw)
    return isHeroId(id) ? id : 'none'
  } catch {
    return 'none'
  }
}

const store = createStoredState<HeroId>(STORAGE_KEY, parse, 'none')

/**
 * Héros débloqués pour les essais (cinq appuis rapides sur une carte
 * verrouillée de l'inventaire) : leurs paliers, retenus à part de la
 * progression, sans qu'aucun boss soit compté vaincu.
 */
const TESTS_KEY = 'fretable.hero-tests.v1'

function parseTests(raw: string | null): readonly number[] {
  if (!raw) return []
  try {
    const data: unknown = JSON.parse(raw)
    return Array.isArray(data)
      ? [...new Set(data.filter((t): t is number => Number.isInteger(t) && t >= 1))]
      : []
  } catch {
    return []
  }
}

const tests = createStoredState<readonly number[]>(TESTS_KEY, parseTests, [])

/** Débloque un héros pour les essais, sans toucher à la progression. */
export function unlockHeroForTesting(hero: HeroInfo): void {
  if (hero.tier === 0) return
  tests.update((tiers) => (tiers.includes(hero.tier) ? null : [...tiers, hero.tier]))
}

/** Un héros se rallie une fois son boss vaincu (ou débloqué pour les essais) ; `none` est toujours là. */
export function heroUnlocked(
  progress: Progress,
  hero: HeroInfo,
  testTiers: readonly number[] = tests.read(),
): boolean {
  return hero.tier === 0 || testTiers.includes(hero.tier) || bossBeaten(progress, hero.tier)
}

/** Héros choisi, s'il est (toujours) débloqué ; `none` sinon. */
export function selectedHero(progress: Progress, chosen: HeroId = store.read()): HeroId {
  return heroUnlocked(progress, heroInfo(chosen)) ? chosen : 'none'
}

/** Choisit le héros des prochaines parties ; un héros verrouillé est refusé. */
export function chooseHero(progress: Progress, id: HeroId): boolean {
  if (!heroUnlocked(progress, heroInfo(id))) return false
  store.update((current) => (current === id ? null : id))
  return true
}

/** Remet le choix à `none` et reverrouille les héros d'essai (tests). */
export function resetHero() {
  store.reset()
  tests.reset()
}

/** Héros choisi et liste des héros avec leur déblocage, mis à jour à chaque victoire ou choix. */
export function useHeroes(): {
  selected: HeroId
  heroes: readonly (HeroInfo & { unlocked: boolean })[]
} {
  const progress = useProgress()
  const chosen = useStoredState(store)
  const testTiers = useStoredState(tests)
  const unlocked = (hero: HeroInfo) => heroUnlocked(progress, hero, testTiers)
  return {
    selected: unlocked(heroInfo(chosen)) ? chosen : 'none',
    heroes: HEROES.map((hero) => ({ ...hero, unlocked: unlocked(hero) })),
  }
}
