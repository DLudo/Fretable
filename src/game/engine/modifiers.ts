import type { FretRange, LevelConfig } from '@/game/levels/levels'
import type { GameState, Perks } from './types'

/**
 * Délai de réponse imposé aux notes ordinaires (ms) : l'anneau ; `null` sans
 * anneau.
 */
export function noteWindowMs(level: Pick<LevelConfig, 'modifiers'>): number | null {
  return level.modifiers?.ringMs ?? null
}

/**
 * Anneau de chaque note ordinaire (ms) : celui du niveau, ou celui du héros
 * (`Perks.ringMs`), le plus court des deux ; `null` sans anneau.
 */
export function noteWindowFor(state: Pick<GameState, 'level' | 'perks'>): number | null {
  const level = noteWindowMs(state.level)
  const hero = state.perks.ringMs
  if (hero === null) return level
  return level === null ? hero : Math.min(level, hero)
}

/** Temps de jeu écoulé à `now` (ms), pauses déduites ; 0 avant le départ. */
export function activeMs(
  state: Pick<GameState, 'startedAt' | 'pausedMs' | 'pausedAt'>,
  now: number,
): number {
  if (state.startedAt === null) return 0
  const end = state.pausedAt ?? now
  return Math.max(0, end - state.startedAt - state.pausedMs)
}

/**
 * Section en cours d'une révision (index dans `modifiers.sections`) : chacune
 * occupe une part égale de la durée du niveau ; le temps accordé en plus
 * prolonge la dernière. `null` hors révision.
 */
export function sectionIndex(
  level: Pick<LevelConfig, 'durationMs' | 'modifiers'>,
  elapsedMs: number,
): number | null {
  const sections = level.modifiers?.sections
  if (!sections?.length) return null
  const length = level.durationMs / sections.length
  return Math.min(sections.length - 1, Math.max(0, Math.floor(elapsedMs / length)))
}

/** Plage de cases où tombent les notes à cet instant : la section en cours d'une révision, sinon celle du niveau. */
export function drawRange(
  level: Pick<LevelConfig, 'durationMs' | 'frets' | 'modifiers'>,
  elapsedMs: number,
): FretRange {
  const index = sectionIndex(level, elapsedMs)
  return index === null ? level.frets : level.modifiers!.sections![index]
}

/** Le niveau tel que le tirage le voit à `now` : cases de la section en cours, s'il y a lieu. */
export function drawLevel(
  state: Pick<GameState, 'level' | 'startedAt' | 'pausedMs' | 'pausedAt'>,
  now: number,
): LevelConfig {
  const frets = drawRange(state.level, activeMs(state, now))
  return frets === state.level.frets ? state.level : { ...state.level, frets }
}

/**
 * Vies d'une partie au départ (niveau à vies), Passion comprise ; `null` sans
 * vies.
 */
export function maxLives(
  state: Pick<GameState, 'level'> & { perks?: Pick<Perks, 'extraLives'> },
): number | null {
  const lives = state.level.modifiers?.lives
  return lives === undefined ? null : lives + (state.perks?.extraLives ?? 0)
}

/**
 * Erreurs qui restent avant la fin de la partie (niveau à vies) ; `null` sans
 * vies. Celles que le médiator neuf ou une note au cœur ont pardonnées ne
 * comptent plus.
 */
export function livesLeft(
  state: Pick<GameState, 'level' | 'mistakes'> &
    Partial<Pick<GameState, 'forgivenMistakes'>> & { perks?: Pick<Perks, 'extraLives'> },
): number | null {
  const lives = maxLives(state)
  const counted = state.mistakes - (state.forgivenMistakes ?? 0)
  return lives === null ? null : Math.max(0, lives - counted)
}
