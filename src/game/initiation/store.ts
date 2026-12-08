import { readWallet } from '@/game/coins/wallet'
import { readProgress } from '@/game/progress/store'
import { createStoredState, useStoredState } from '@/lib/stored-state'
import { parseHints, recordHint, EMPTY_HINTS, hintKey, type HintMemory } from './hints'

/** Noms qui s'estompent : la mémoire de chaque case, gardée dans le navigateur. */
const hints = createStoredState<HintMemory>('fretslayer.name-hints.v1', parseHints, EMPTY_HINTS)

export const readHints = (): HintMemory => hints.read()
/** Mémoire des noms, mise à jour à chaque réponse (y compris depuis un autre onglet). */
export const useHints = (): HintMemory => useStoredState(hints)

/** Retient une réponse à la case de la note demandée. */
export function rememberHint(stringIndex: number, fret: number, correct: boolean): void {
  hints.update((memory) => {
    const next = recordHint(memory, hintKey(stringIndex, fret), correct)
    return next === memory ? null : next
  })
}

export const resetHints = () => hints.reset()

/** Prologue de l'initiation (l'« entraînement » de l'accueil) achevé, ou passé. */
const prologue = createStoredState<boolean>(
  'fretslayer.prologue.v1',
  (raw) => raw === 'true',
  false,
)

export const prologueDone = (): boolean => prologue.read()
export const usePrologueDone = (): boolean => useStoredState(prologue)
export const completePrologue = () => prologue.update((done) => (done ? null : true))
export const resetPrologue = () => prologue.reset()

/**
 * Tout premier lancement : ni prologue achevé, ni partie gagnée, ni pièce
 * jamais créditée. Le jeu s'ouvre alors sur l'entraînement, sans passer par
 * l'accueil ; un joueur d'avant l'initiation n'y est pas renvoyé.
 */
export const isNewcomer = (): boolean =>
  !prologueDone() &&
  Object.keys(readProgress().games).length === 0 &&
  readWallet().receipts.length === 0
