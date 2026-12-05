import { GAME_FEEL, GUARDIAN_RULES, SCALE_RULES } from '@/game/config'
import { isUntimed, noteWindowFor } from './modifiers'
import type { GameState, GuessResult } from './types'

/** Temps imparti à la partie (ms) : celui du niveau, plus le temps accordé en cours de route. */
export function totalDurationMs(state: Pick<GameState, 'level' | 'bonusTimeMs'>): number {
  return state.level.durationMs + state.bonusTimeMs
}

/**
 * Échéance (`performance.now()`) de la partie, ou `null` avant le départ,
 * pendant une pause ou une suspension (le temps ne court pas), et dans une
 * partie sans compte à rebours (`isUntimed`). Les pauses passées la repoussent
 * d'autant.
 */
export function deadlineAt(
  state: Pick<
    GameState,
    'level' | 'bonusTimeMs' | 'startedAt' | 'pausedAt' | 'pausedMs' | 'suspendedAt'
  >,
): number | null {
  if (
    state.startedAt === null ||
    state.pausedAt !== null ||
    state.suspendedAt !== null ||
    isUntimed(state.level)
  ) {
    return null
  }
  return state.startedAt + totalDurationMs(state) + state.pausedMs
}

/**
 * Échéance de la note du parcours de gamme en attente de réponse : son anneau
 * (`SCALE_RULES.noteMs`) se vide à cet instant. `null` hors parcours, ou
 * pendant la révélation d'une réponse.
 */
export function scaleNoteDeadlineAt(
  state: Pick<
    GameState,
    'phase' | 'locked' | 'challenge' | 'challengeShownAt' | 'scaleRun' | 'suspendedAt'
  >,
): number | null {
  const { phase, locked, challenge, challengeShownAt, scaleRun, suspendedAt } = state
  if (phase !== 'playing' || locked || !scaleRun || challenge?.scale !== true) return null
  if (suspendedAt !== null) return null
  return challengeShownAt === null ? null : challengeShownAt + SCALE_RULES.noteMs
}

/**
 * Temps de jeu effectif d'une partie terminée (ms) : de la première note à la
 * fin, sans les pauses (parcours de gamme). 0 avant la fin.
 */
export function playedMs(
  state: Pick<GameState, 'startedAt' | 'endedAt'> & Partial<Pick<GameState, 'pausedMs'>>,
): number {
  const { startedAt, endedAt, pausedMs = 0 } = state
  if (startedAt === null || endedAt === null) return 0
  return Math.max(0, endedAt - startedAt - pausedMs)
}

/**
 * Échéance de la note ordinaire en attente, quand le niveau lui impose un
 * délai (anneau) : passé ce moment, elle est manquée. Ni les notes
 * de triade, ni celles du parcours de gamme ou du coup de pouce n'en ont ;
 * en pause ou suspendue, l'échéance attend la reprise.
 */
export function noteDeadlineAt(
  state: Pick<
    GameState,
    | 'phase'
    | 'locked'
    | 'challenge'
    | 'challengeShownAt'
    | 'level'
    | 'perks'
    | 'pausedAt'
    | 'suspendedAt'
  >,
): number | null {
  const { phase, locked, challenge, challengeShownAt, pausedAt, suspendedAt } = state
  if (phase !== 'playing' || locked || !challenge || challengeShownAt === null) return null
  if (challenge.triad || challenge.scale || challenge.assist) return null
  if (pausedAt !== null || suspendedAt !== null) return null
  const window = noteWindowFor(state)
  return window === null ? null : challengeShownAt + window
}

/**
 * Temps de réaction moyen d'une partie, celui de l'écran de fin : la moyenne
 * des bonnes réponses (une erreur n'a rien trouvé), notes de triade comprises,
 * mais sans le parcours de gamme, dont la forme s'affiche d'avance. Même
 * mesure que le temps moyen de l'écran Statistiques. `null` sans bonne réponse.
 */
export function gameReactionMs(results: readonly GuessResult[]): number | null {
  const times = results.flatMap((result) =>
    result.correct && result.reactionMs !== null && result.bonus !== 'scale'
      ? [result.reactionMs]
      : [],
  )
  return times.length ? times.reduce((sum, ms) => sum + ms, 0) / times.length : null
}

/**
 * Palier du combo en cours, pour la prochaine réponse : bleu (`combo`), ou
 * enflammé (`fire`) sur un gardien après une longue série de bonnes réponses ;
 * `null` sans combo.
 */
export function comboTier(
  state: Pick<GameState, 'combo' | 'comboStreak' | 'level'>,
): 'combo' | 'fire' | null {
  if (state.combo === null) return null
  return state.level.guardian === true && state.comboStreak >= GUARDIAN_RULES.fire.streak
    ? 'fire'
    : 'combo'
}

/** Durée du décompte 3, 2, 1 avant la première note (ms). */
export function startCountdownMs(): number {
  return Math.max(0, GAME_FEEL.startCountdownFrom) * Math.max(0, GAME_FEEL.startCountdownStepMs)
}

/**
 * Instant où le décompte s'achève et où la partie démarre, ou `null` hors
 * décompte (ou décompte suspendu).
 */
export function playStartsAt(
  state: Pick<GameState, 'phase' | 'startingAt'> & Partial<Pick<GameState, 'suspendedAt'>>,
): number | null {
  if (state.phase !== 'starting' || state.startingAt === null) return null
  if (state.suspendedAt != null) return null
  return state.startingAt + startCountdownMs()
}

/** Chiffre du décompte à afficher à l'instant `now` (3, 2, 1), ou `null` hors décompte. */
export function countdownDigit(
  state: Pick<GameState, 'phase' | 'startingAt'>,
  now: number,
): number | null {
  const end = playStartsAt(state)
  if (end === null || now >= end || GAME_FEEL.startCountdownStepMs <= 0) return null
  const elapsed = Math.max(0, now - state.startingAt!)
  return GAME_FEEL.startCountdownFrom - Math.floor(elapsed / GAME_FEEL.startCountdownStepMs)
}

/**
 * Instant (`performance.now()`) où l'écran de fin peut s'afficher, ou `null`
 * hors fin de partie. Il attend que la dernière révélation ait eu le temps de
 * vivre : `max(fin, dernière tentative + délai)`. Vaut `endedAt` quand rien
 * n'est à attendre (affichage immédiat).
 */
export function endScreenAt(
  state: Pick<GameState, 'phase' | 'endedAt' | 'lastResult'>,
): number | null {
  const { phase, endedAt, lastResult } = state
  if (endedAt === null || (phase !== 'won' && phase !== 'lost')) return null
  if (!lastResult) return endedAt
  const hold = phase === 'won' ? GAME_FEEL.victoryDelayMs : GAME_FEEL.defeatDelayMs
  return Math.max(endedAt, lastResult.at + hold)
}
