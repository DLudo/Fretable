import { readProgress, useProgress } from '@/game/progress'
import { createStoredState, useStoredState } from '@/lib/stored-state'
import type { ChallengeId } from './catalog'
import {
  challengesUnlocked,
  NO_CHALLENGE_RECORDS,
  parseChallengeRecords,
  recordChallengeWin,
  type ChallengeRecord,
  type ChallengeRecords,
} from './records'

const store = createStoredState(
  'fretslayer.challenges.v1',
  parseChallengeRecords,
  NO_CHALLENGE_RECORDS,
)

export const readChallengeRecords = (): ChallengeRecords => store.read()

/** Records des challenges, mis à jour à chaque victoire (y compris depuis un autre onglet). */
export const useChallengeRecords = (): ChallengeRecords => useStoredState(store)

/** Retient une victoire (le stockage est relu juste avant : rien d'un autre onglet n'est écrasé). */
export function rememberChallengeWin(id: ChallengeId, result: ChallengeRecord): ChallengeRecords {
  return store.update((records) => {
    const next = recordChallengeWin(records, id, result)
    return next === records ? null : next
  })
}

/**
 * Mode ouvert pour les essais (cinq appuis rapides sur l'écran des challenges
 * verrouillé) : retenu à part de la progression, sans que le boss du palier 6
 * soit compté vaincu.
 */
const tests = createStoredState('fretslayer.challenges-test.v1', (raw) => raw === 'true', false)

/** Ouvre le mode Challenges pour les essais, sans toucher à la progression. */
export function unlockChallengesForTesting(): void {
  tests.update((open) => (open ? null : true))
}

/** Le mode Challenges est ouvert (campagne finie, ou essais). */
export const readChallengesUnlocked = (): boolean =>
  challengesUnlocked(readProgress(), tests.read())

/** Le mode Challenges est ouvert, mis à jour à chaque victoire ou déblocage d'essai. */
export function useChallengesUnlocked(): boolean {
  const progress = useProgress()
  const testUnlocked = useStoredState(tests)
  return challengesUnlocked(progress, testUnlocked)
}

/** Efface les records et referme le mode ouvert pour les essais (tests). */
export function resetChallengeRecords() {
  store.reset()
  tests.reset()
}
