import { createStoredState, useStoredState } from '@/lib/stored-state'
import { DEFAULT_SOUND_SETTINGS, parseSoundSettings, type SoundSettings } from './settings'

const sound = createStoredState('fretable.sound.v1', parseSoundSettings, DEFAULT_SOUND_SETTINGS)

export const readSoundSettings = (): SoundSettings => sound.read()
export const useSoundSettings = (): SoundSettings => useStoredState(sound)
export const updateSoundSettings = (patch: Partial<SoundSettings>) =>
  sound.update((current) => ({ ...current, ...patch }))
export const subscribeSoundSettings = (listener: () => void) => sound.subscribe(listener)
