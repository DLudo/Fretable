import { createStoredState, useStoredState } from '@/lib/stored-state'
import type { ChallengeId } from './catalog'
import {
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

/** Efface les records (tests). */
export function resetChallengeRecords() {
  store.reset()
}
