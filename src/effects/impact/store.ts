import { useSyncExternalStore } from 'react'

import { createStoredState } from '@/lib/stored-state'
import {
  DEFAULT_IMPACT_FPS,
  DEFAULT_IMPACT_TUNING,
  IMPACT_EASES,
  TUNING_RANGES,
  VARIANT_RANGES,
  type ImpactEase,
  type ImpactTierTuning,
  type ImpactTuning,
  type ImpactVariant,
} from './config'
import { HIT_TIERS, type HitTier } from './tiers'

/**
 * Réglages des impacts retouchés dans le lab : gardés dans le navigateur et
 * appliqués partout (lab et jeu), par-dessus `DEFAULT_IMPACT_TUNING`. Une
 * valeur stockée illisible ou hors bornes retombe sur la valeur par défaut.
 */

const HEX = /^#[0-9a-f]{6}$/i

const num = (value: unknown, range: { min: number; max: number }, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(range.max, Math.max(range.min, value))
    : fallback

function sanitizeVariant(raw: unknown, fallback: ImpactVariant): ImpactVariant {
  const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const out = { ...fallback }
  for (const key of Object.keys(VARIANT_RANGES) as (keyof ImpactVariant)[])
    out[key] = num(v[key], VARIANT_RANGES[key], fallback[key])
  return out
}

function sanitizeTier(raw: unknown, fallback: ImpactTierTuning): ImpactTierTuning {
  const t = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const out: ImpactTierTuning = { ...fallback }
  for (const key of Object.keys(TUNING_RANGES) as (keyof typeof TUNING_RANGES)[])
    out[key] = num(t[key], TUNING_RANGES[key], fallback[key])
  if (typeof t.color === 'string' && HEX.test(t.color)) out.color = t.color
  if (typeof t.core === 'string' && HEX.test(t.core)) out.core = t.core
  if ((IMPACT_EASES as readonly unknown[]).includes(t.ease)) out.ease = t.ease as ImpactEase
  const variants = Array.isArray(t.variants) ? t.variants : []
  out.variants = [0, 1, 2].map((i) =>
    sanitizeVariant(variants[i], fallback.variants[i]),
  ) as ImpactTierTuning['variants']
  return out
}

export function sanitizeTuning(raw: unknown): ImpactTuning {
  const t = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  return Object.fromEntries(
    HIT_TIERS.map((tier) => [tier, sanitizeTier(t[tier], DEFAULT_IMPACT_TUNING[tier])]),
  ) as ImpactTuning
}

const store = createStoredState<ImpactTuning>(
  'fretslayer.impact-tuning',
  (raw) => (raw === null ? DEFAULT_IMPACT_TUNING : sanitizeTuning(JSON.parse(raw))),
  DEFAULT_IMPACT_TUNING,
)

export function getImpactTuning(): ImpactTuning {
  return store.read()
}

export function setTierTuning(tier: HitTier, next: ImpactTierTuning): void {
  store.update((all) => ({ ...all, [tier]: sanitizeTier(next, DEFAULT_IMPACT_TUNING[tier]) }))
}

export function replaceImpactTuning(next: unknown): void {
  store.update(() => sanitizeTuning(next))
}

/** Remet un palier (ou tous) aux valeurs du code. */
export function resetImpactTuning(tier?: HitTier): void {
  if (!tier) {
    store.update(() => DEFAULT_IMPACT_TUNING)
    fpsStore.update(() => DEFAULT_IMPACT_FPS)
  } else store.update((all) => ({ ...all, [tier]: DEFAULT_IMPACT_TUNING[tier] }))
}

export function useImpactTuning(): ImpactTuning {
  return useSyncExternalStore(store.subscribe, store.read, () => DEFAULT_IMPACT_TUNING)
}

/* — Cadence — */

const fpsStore = createStoredState<number>(
  'fretslayer.impact-fps',
  (raw) => {
    const n = raw === null ? DEFAULT_IMPACT_FPS : Number(JSON.parse(raw))
    return Number.isFinite(n) && n >= 0 && n <= 240 ? Math.round(n) : DEFAULT_IMPACT_FPS
  },
  DEFAULT_IMPACT_FPS,
)

/** Cadence des impacts (i/s) ; 0 : celle de l'écran. */
export function getImpactFps(): number {
  return fpsStore.read()
}

export function setImpactFps(fps: number): void {
  fpsStore.update(() => Math.max(0, Math.min(240, Math.round(fps))))
}

export function useImpactFps(): number {
  return useSyncExternalStore(fpsStore.subscribe, fpsStore.read, () => DEFAULT_IMPACT_FPS)
}

/* — Aperçu du lab : variation imposée (non conservée) — */

let forcedVariant: number | null = null
const variantListeners = new Set<() => void>()

/** Variation imposée par le lab (`null` : tirage au hasard, comme en jeu). */
export function getForcedVariant(): number | null {
  return forcedVariant
}

export function setForcedVariant(index: number | null): void {
  forcedVariant = index
  variantListeners.forEach((l) => l())
}

export function useForcedVariant(): number | null {
  return useSyncExternalStore(
    (l) => {
      variantListeners.add(l)
      return () => variantListeners.delete(l)
    },
    () => forcedVariant,
    () => null,
  )
}

/* — Variations — */

const lastVariant: Partial<Record<HitTier, number>> = {}

/** Variation de la frappe : imposée par le lab, sinon tirée sans répéter la précédente du palier. */
export function pickVariant(tier: HitTier, seed: number, forced: number | null): number {
  if (forced !== null) return forced
  const previous = lastVariant[tier]
  let index = seed % 3
  if (index === previous) index = (index + 1 + ((seed >>> 3) % 2)) % 3
  lastVariant[tier] = index
  return index
}
