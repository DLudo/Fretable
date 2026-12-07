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

/** Prologue de l'initiation achevé (ou passé) : « Jouer » mène alors droit au monde. */
const prologue = createStoredState<boolean>(
  'fretslayer.prologue.v1',
  (raw) => raw === 'true',
  false,
)

export const prologueDone = (): boolean => prologue.read()
export const usePrologueDone = (): boolean => useStoredState(prologue)
export const completePrologue = () => prologue.update((done) => (done ? null : true))
export const resetPrologue = () => prologue.reset()
