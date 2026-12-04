/** Réglages du son, retenus dans le navigateur (`fretable.sound.v1`). */
export interface SoundSettings {
  enabled: boolean
  /** Volume général, de 0 à 1. */
  volume: number
}

export const DEFAULT_SOUND_SETTINGS: SoundSettings = { enabled: true, volume: 0.8 }

export function parseSoundSettings(raw: string | null): SoundSettings {
  if (!raw) return DEFAULT_SOUND_SETTINGS
  try {
    const data = JSON.parse(raw) as Partial<Record<keyof SoundSettings, unknown>> | null
    const volume =
      typeof data?.volume === 'number' && Number.isFinite(data.volume) ? data.volume : null
    return {
      enabled: data?.enabled !== false,
      volume: volume === null ? DEFAULT_SOUND_SETTINGS.volume : Math.min(1, Math.max(0, volume)),
    }
  } catch {
    return DEFAULT_SOUND_SETTINGS
  }
}
