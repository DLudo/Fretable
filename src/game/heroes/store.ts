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
 * `?heroes` / `#heroes` : tous les héros ouverts, boss vaincus ou non
 * (testeurs). Rien n'est retenu : sans le paramètre, chacun se mérite.
 */
const allUnlocked = (): boolean => {
  if (typeof window === 'undefined') return false
  return (
    new URLSearchParams(window.location.search).has('heroes') || window.location.hash === '#heroes'
  )
}

/** Un héros se rallie une fois son boss vaincu ; `none` est toujours là. */
export function heroUnlocked(progress: Progress, hero: HeroInfo): boolean {
  return hero.tier === 0 || allUnlocked() || bossBeaten(progress, hero.tier)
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

/** Remet le choix à `none` (tests). */
export function resetHero() {
  store.reset()
}

/** Héros choisi et liste des héros avec leur déblocage, mis à jour à chaque victoire ou choix. */
export function useHeroes(): {
  selected: HeroId
  heroes: readonly (HeroInfo & { unlocked: boolean })[]
} {
  const progress = useProgress()
  const chosen = useStoredState(store)
  return {
    selected: selectedHero(progress, chosen),
    heroes: HEROES.map((hero) => ({ ...hero, unlocked: heroUnlocked(progress, hero) })),
  }
}
