import { createStoredState, useStoredState } from '@/lib/stored-state'

/**
 * Vitesse de défilement des notes du boss, réglée par le joueur, en pour cent
 * de l'allure prévue pour chaque monde : 100, l'allure d'origine du palier ;
 * 50, deux fois plus lent ; 150, une fois et demie plus vite. Elle s'applique
 * à toute la partition (trajet des fantômes, écart entre les notes, notes
 * bonus et tenues), comme le `tempo` du monde ; les fenêtres de jugement, elles,
 * ne bougent pas. Retenue dans le navigateur (`fretable.boss-speed.v1`).
 */
export const BOSS_SPEED = { min: 50, max: 150, default: 100, step: 5 } as const

export interface BossSpeedSettings {
  /** Vitesse en pour cent, entière, de `BOSS_SPEED.min` à `BOSS_SPEED.max`. */
  percent: number
}

export const DEFAULT_BOSS_SPEED: BossSpeedSettings = { percent: BOSS_SPEED.default }

/** Ramène une saisie quelconque dans la plage permise (`null` si ce n'est pas un nombre). */
export function clampBossSpeed(value: number): number | null {
  if (!Number.isFinite(value)) return null
  return Math.min(BOSS_SPEED.max, Math.max(BOSS_SPEED.min, Math.round(value)))
}

export function parseBossSpeed(raw: string | null): BossSpeedSettings {
  if (!raw) return DEFAULT_BOSS_SPEED
  try {
    const data = JSON.parse(raw) as { percent?: unknown } | null
    const percent = typeof data?.percent === 'number' ? clampBossSpeed(data.percent) : null
    return percent === null ? DEFAULT_BOSS_SPEED : { percent }
  } catch {
    return DEFAULT_BOSS_SPEED
  }
}

const store = createStoredState('fretable.boss-speed.v1', parseBossSpeed, DEFAULT_BOSS_SPEED)

export const readBossSpeed = (): BossSpeedSettings => store.read()
export const useBossSpeed = (): BossSpeedSettings => useStoredState(store)
export const setBossSpeed = (value: number) => {
  const percent = clampBossSpeed(value)
  if (percent === null) return
  store.update((current) => (current.percent === percent ? null : { percent }))
}
