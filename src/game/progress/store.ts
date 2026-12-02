import { createStoredState, useStoredState } from '@/lib/stored-state'
import { EMPTY_PROGRESS, MAX_STARS, recordBossWin, recordWin, type Progress } from './progress'

const STORAGE_KEY = 'fretable.progress.v1'

/** Progression relue du stockage : clés et notes illisibles écartées. */
function parse(raw: string | null): Progress {
  if (!raw) return EMPTY_PROGRESS
  try {
    const data = JSON.parse(raw) as { games?: unknown }
    if (typeof data.games !== 'object' || data.games === null) return EMPTY_PROGRESS
    const games: Record<string, number> = {}
    for (const [key, stars] of Object.entries(data.games)) {
      if (!/^[a-z0-9-]+#\d+$/.test(key)) continue
      if (
        typeof stars === 'number' &&
        Number.isInteger(stars) &&
        stars >= 1 &&
        stars <= MAX_STARS
      ) {
        games[key] = stars
      }
    }
    return { games }
  } catch {
    return EMPTY_PROGRESS
  }
}

const store = createStoredState(STORAGE_KEY, parse, EMPTY_PROGRESS)

export function readProgress(): Progress {
  return store.read()
}

/** Retient une partie gagnée (le stockage est relu juste avant : rien d'un autre onglet n'est écrasé). */
export function rememberWin(levelId: string, game: number, stars: number): Progress {
  return store.update((progress) => {
    const next = recordWin(progress, levelId, game, stars)
    return next === progress ? null : next
  })
}

/** Retient une victoire contre le boss d'un palier : son héros rejoint l'inventaire. */
export function rememberBossWin(tier: number, stars: number): Progress {
  return store.update((progress) => {
    const next = recordBossWin(progress, tier, stars)
    return next === progress ? null : next
  })
}

/** Efface la progression (tests, réglages). */
export function resetProgress() {
  store.reset()
}

/** Progression dans le monde, mise à jour à chaque victoire (y compris depuis un autre onglet). */
export function useProgress(): Progress {
  return useStoredState(store)
}
