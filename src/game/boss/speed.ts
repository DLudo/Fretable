import { createStoredState, useStoredState } from '@/lib/stored-state'

/**
 * Vitesse de défilement des notes du boss, réglée par le joueur, en pour cent
 * de l'allure de référence (`BOSS_RULES.travelMs`), la même à tous les paliers :
 * 25, quatre fois plus lent ; 600, six fois plus vite. Elle seule règle la
 * course des fantômes (trajet des notes ordinaires et des notes bonus) ; la
 * cadence (écart entre les notes) et la durée des tenues suivent le palier, et
 * les fenêtres de jugement ne bougent pas. Retenue dans le navigateur (`fretable.boss-speed.v1`).
 */
export const BOSS_SPEED = { min: 25, max: 600, default: 100, step: 5, fastStep: 25 } as const

/**
 * Position (0 à 1) d'une vitesse sur la course du curseur : 100 % au centre,
 * la moitié gauche de 25 à 100 %, la moitié droite de 100 à 600 %.
 */
export function bossSpeedToRatio(percent: number): number {
  const { min, max, default: mid } = BOSS_SPEED
  return percent <= mid
    ? ((percent - min) / (mid - min)) * 0.5
    : 0.5 + ((percent - mid) / (max - mid)) * 0.5
}

/** Vitesse (en pour cent, arrondie au pas) à la position `ratio` (0 à 1) du curseur. */
export function bossSpeedFromRatio(ratio: number): number {
  const { min, max, default: mid, step } = BOSS_SPEED
  const r = Math.min(1, Math.max(0, ratio))
  const raw = r <= 0.5 ? min + (r / 0.5) * (mid - min) : mid + ((r - 0.5) / 0.5) * (max - mid)
  return Math.min(max, Math.max(min, Math.round(raw / step) * step))
}

export interface BossSpeedSettings {
  /** Vitesse en pour cent, entière, de `BOSS_SPEED.min` à `BOSS_SPEED.max`. */
  percent: number
}

export const DEFAULT_BOSS_SPEED: BossSpeedSettings = { percent: BOSS_SPEED.default }

/** Trajet d'un fantôme (ms) à la vitesse `percent` : `travelMs` à 100 %. */
export const bossTravelAt = (travelMs: number, percent: number): number =>
  Math.round((travelMs * BOSS_SPEED.default) / percent)

/**
 * Vitesse voisine de `percent`, d'un cran dans le sens `direction` (flèches du
 * clavier) : 5 % sous l'allure de référence, 25 % au-dessus, où la course est
 * plus longue.
 */
export function nudgeBossSpeed(percent: number, direction: 1 | -1): number {
  const { default: mid, step, fastStep } = BOSS_SPEED
  const fast = direction > 0 ? percent >= mid : percent > mid
  const size = fast ? fastStep : step
  const next =
    direction > 0
      ? Math.floor(percent / size) * size + size
      : Math.ceil(percent / size) * size - size
  return clampBossSpeed(next) ?? percent
}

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
