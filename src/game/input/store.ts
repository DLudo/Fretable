import { createStoredState, useStoredState } from '@/lib/stored-state'
import type { PitchClass } from '@/game/music/notes'
import {
  assignKey,
  DEFAULT_KEY_BINDINGS,
  parseKeyBindings,
  unbindKey,
  type Assignment,
  type KeyBinding,
  type KeyBindings,
} from './keymap'
import { DEFAULT_MIDI_SETTINGS, parseMidiSettings, type MidiSettings } from './midi'

const BINDINGS_KEY = 'fretable.keybindings.v1'
const MIDI_KEY = 'fretable.midi.v1'

const bindings = createStoredState(BINDINGS_KEY, parseKeyBindings, DEFAULT_KEY_BINDINGS)
const midi = createStoredState(MIDI_KEY, parseMidiSettings, DEFAULT_MIDI_SETTINGS)

/** Touches courantes, lues à chaque frappe. */
export const readKeyBindings = (): KeyBindings => bindings.read()
/** Touches courantes, mises à jour à chaque réglage (y compris depuis un autre onglet). */
export const useKeyBindings = (): KeyBindings => useStoredState(bindings)

/** Attribue une touche à une note (échange avec la note qui la tenait). */
export function bindNoteKey(pc: PitchClass, binding: KeyBinding): Assignment['swapped'] {
  let swapped: Assignment['swapped'] = null
  bindings.update((current) => {
    const result = assignKey(current, pc, binding)
    swapped = result.swapped
    return result.bindings
  })
  return swapped
}

export const unbindNoteKey = (pc: PitchClass) =>
  bindings.update((current) => unbindKey(current, pc))

export const setShiftSharps = (shiftSharps: boolean) =>
  bindings.update((current) =>
    current.shiftSharps === shiftSharps ? null : { ...current, shiftSharps },
  )

/** Rétablit les touches d'origine. */
export const resetKeyBindings = () => bindings.reset()

export const readMidiSettings = (): MidiSettings => midi.read()
export const useMidiSettings = (): MidiSettings => useStoredState(midi)
export const updateMidiSettings = (patch: Partial<MidiSettings>) =>
  midi.update((current) => ({ ...current, ...patch }))
