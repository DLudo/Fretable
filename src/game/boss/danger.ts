import { BOSS_RULES, GAME_FEEL } from '@/game/config'
import type { BossState } from './types'
import type { BossRules } from './reducer'

type LifeState = Pick<BossState, 'phase' | 'suspendedAt' | 'life'>
type LifeRules = Pick<BossRules, 'life'>

/**
 * Danger contre le boss : la vie du joueur au quart ou moins
 * (`GAME_FEEL.bossLowLifeRatio`), combat en cours. Même règle pour le liseré
 * rouge du pourtour de l'écran et pour les cordes neuves.
 */
export function bossInDanger(state: LifeState, rules: LifeRules = BOSS_RULES): boolean {
  return (
    state.phase === 'playing' &&
    state.suspendedAt === null &&
    state.life > 0 &&
    state.life / rules.life.max <= GAME_FEEL.bossLowLifeRatio
  )
}

/** Danger imminent : la vie du joueur sous `GAME_FEEL.bossCriticalLifeRatio`, le liseré s'accélère. */
export function bossInCriticalDanger(state: LifeState, rules: LifeRules = BOSS_RULES): boolean {
  return (
    bossInDanger(state, rules) && state.life / rules.life.max <= GAME_FEEL.bossCriticalLifeRatio
  )
}
