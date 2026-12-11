import { createStoredState, useStoredState } from '@/lib/stored-state'
import { BASICS_END } from './lessons'

/**
 * Avancée du Learning basics, gardée dans le navigateur : l'étape la plus
 * lointaine atteinte (de 0, l'explication du premier principe, à `BASICS_END`,
 * les félicitations). Le fil d'Ariane ouvre toutes les étapes jusqu'à elle.
 */
export interface BasicsProgress {
  reached: number
}

const EMPTY_BASICS: BasicsProgress = { reached: 0 }

export function parseBasics(raw: string | null): BasicsProgress {
  if (!raw) return EMPTY_BASICS
  try {
    const data: unknown = JSON.parse(raw)
    const reached = (data as Partial<BasicsProgress> | null)?.reached
    if (!Number.isInteger(reached)) return EMPTY_BASICS
    return { reached: Math.min(BASICS_END, Math.max(0, reached!)) }
  } catch {
    return EMPTY_BASICS
  }
}

const basics = createStoredState<BasicsProgress>(
  'fretslayer.learning-basics.v1',
  parseBasics,
  EMPTY_BASICS,
)

export const readBasics = (): BasicsProgress => basics.read()
export const useBasics = (): BasicsProgress => useStoredState(basics)

/** Retient qu'une étape est atteinte (sans jamais reculer). */
export function reachBasicsStep(step: number): void {
  basics.update((state) =>
    step > state.reached ? { reached: Math.min(BASICS_END, Math.max(0, step)) } : null,
  )
}

export const resetBasics = () => basics.reset()

/** Parcours achevé : les félicitations atteintes une fois. */
export const basicsDone = (progress: BasicsProgress): boolean => progress.reached >= BASICS_END

/**
 * Étape où rouvrir le parcours : la plus lointaine atteinte, ou, parcours
 * achevé, son début (toutes les étapes restent ouvertes au fil d'Ariane).
 */
export const resumeStep = (progress: BasicsProgress): number =>
  basicsDone(progress) ? 0 : progress.reached

/**
 * Niveau déclaré à la fin du prologue : débutant (le Learning basics), ou
 * intermédiaire (l'accueil). `null` tant que le joueur n'a pas répondu.
 */
export type PlayerLevel = 'beginner' | 'intermediate'

const playerLevel = createStoredState<PlayerLevel | null>(
  'fretslayer.player-level.v1',
  (raw) => {
    if (!raw) return null
    try {
      const value: unknown = JSON.parse(raw)
      return value === 'beginner' || value === 'intermediate' ? value : null
    } catch {
      return null
    }
  },
  null,
)

export const readPlayerLevel = (): PlayerLevel | null => playerLevel.read()
export const usePlayerLevel = (): PlayerLevel | null => useStoredState(playerLevel)
export const rememberPlayerLevel = (level: PlayerLevel) =>
  playerLevel.update((current) => (current === level ? null : level))
export const resetPlayerLevel = () => playerLevel.reset()
