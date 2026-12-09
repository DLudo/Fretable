import { GAME_FEEL } from '@/game/config'
import { isUntimed, livesLeft } from './modifiers'
import { deadlineAt, totalDurationMs } from './selectors'
import type { GameState } from './types'

/**
 * Danger : la règle du liseré rouge qui pulse sur le pourtour de l'écran
 * (`DangerGlow`), et qui déclenche aussi les cordes neuves. La partie est en
 * danger dans le dernier quart du chrono (`GAME_FEEL.runningOutRatio`), ou sur
 * le dernier cœur d'une partie à vies ; jamais hors du jeu en cours (décompte,
 * pause, suspension, fin).
 */

type RunningState = Pick<GameState, 'phase' | 'startedAt' | 'pausedAt' | 'suspendedAt'>

type DangerState = RunningState &
  Pick<GameState, 'level' | 'bonusTimeMs' | 'pausedMs' | 'mistakes' | 'forgivenMistakes' | 'perks'>

/** Le temps court : partie lancée, ni en pause ni suspendue. */
function running(state: RunningState): boolean {
  return (
    state.phase === 'playing' &&
    state.startedAt !== null &&
    state.pausedAt === null &&
    state.suspendedAt === null
  )
}

/** Dernier quart du chrono, `remaining` ms restantes (partie chronométrée en cours). */
export function isRunningOut(
  state: RunningState & Pick<GameState, 'level' | 'bonusTimeMs'>,
  remaining: number,
): boolean {
  if (!running(state) || isUntimed(state.level)) return false
  return remaining > 0 && remaining <= totalDurationMs(state) * GAME_FEEL.runningOutRatio
}

/** Dernier cœur d'une partie à vies (gardiens), en cours. */
export function isOnLastHeart(
  state: RunningState & Pick<GameState, 'level' | 'mistakes' | 'forgivenMistakes' | 'perks'>,
): boolean {
  return running(state) && livesLeft(state) === 1
}

/**
 * Instant (`performance.now()`) où la partie entre en danger si rien ne change :
 * le départ de la partie (un instant passé) si elle y est déjà, `null` hors du
 * jeu ou quand rien ne l'y mène (plus d'un cœur, sans chrono).
 */
export function dangerAt(state: DangerState): number | null {
  if (!running(state)) return null
  if (isOnLastHeart(state)) return state.startedAt
  const deadline = deadlineAt(state)
  return deadline === null ? null : deadline - totalDurationMs(state) * GAME_FEEL.runningOutRatio
}

/** La partie est-elle en danger à l'instant `now` ? */
export function inDanger(state: DangerState, now: number): boolean {
  if (isOnLastHeart(state)) return true
  const from = dangerAt(state)
  const deadline = deadlineAt(state)
  return from !== null && deadline !== null && now >= from && now < deadline
}
