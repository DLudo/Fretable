import { useSyncExternalStore } from 'react'

import { createStoredState } from '@/lib/stored-state'

/**
 * Grain : un bruit fin posé sur les dégradés pour un rendu plus organique.
 *
 * Une seule petite texture de bruit, générée une fois, décalée au hasard à
 * chaque image (aucun filtre SVG `feTurbulence`, trop coûteux). Deux portées :
 * - `effects` : le grain ronge les canvas d'effets (impacts, aura) en
 *   `destination-out` ; il ne touche que ce qui est dessiné, sans calque en plus ;
 * - `screen` : un voile de grain sur tout l'écran, en lumière douce.
 */

export const GRAIN_SCOPES = ['off', 'effects', 'screen'] as const
export type GrainScope = (typeof GRAIN_SCOPES)[number]

export interface GrainSettings {
  scope: GrainScope
  /** Intensité (0 → 1). */
  intensity: number
  /** Taille du grain (× px). */
  size: number
  /** Renouvellement du grain (i/s) ; 0 : grain figé. */
  fps: number
}

export const DEFAULT_GRAIN: GrainSettings = {
  scope: 'effects',
  intensity: 0.35,
  size: 1.5,
  fps: 24,
}

export const GRAIN_RANGES = {
  intensity: { min: 0, max: 1, step: 0.01, label: 'Intensité' },
  size: { min: 0.25, max: 4, step: 0.05, label: 'Taille du grain' },
  fps: { min: 0, max: 30, step: 1, label: 'Vitesse (renouvellements par seconde)' },
} as const

export const GRAIN_SCOPE_NAMES: Record<GrainScope, string> = {
  off: 'Aucun',
  effects: 'Effets seuls',
  screen: 'Tout l’écran',
}

const clamp = (v: unknown, r: { min: number; max: number }, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : fallback

export function sanitizeGrain(raw: unknown): GrainSettings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  return {
    scope: (GRAIN_SCOPES as readonly unknown[]).includes(r.scope)
      ? (r.scope as GrainScope)
      : DEFAULT_GRAIN.scope,
    intensity: clamp(r.intensity, GRAIN_RANGES.intensity, DEFAULT_GRAIN.intensity),
    size: clamp(r.size, GRAIN_RANGES.size, DEFAULT_GRAIN.size),
    fps: Math.round(clamp(r.fps, GRAIN_RANGES.fps, DEFAULT_GRAIN.fps)),
  }
}

const store = createStoredState<GrainSettings>(
  'fretslayer.grain',
  (raw) => (raw === null ? DEFAULT_GRAIN : sanitizeGrain(JSON.parse(raw))),
  DEFAULT_GRAIN,
)

export function getGrain(): GrainSettings {
  return store.read()
}

export function setGrain(next: GrainSettings): void {
  store.update(() => sanitizeGrain(next))
}

export function resetGrain(): void {
  store.update(() => DEFAULT_GRAIN)
}

export function useGrain(): GrainSettings {
  return useSyncExternalStore(store.subscribe, store.read, () => DEFAULT_GRAIN)
}

/* — Texture — */

/** Côté (px) de la texture de bruit, répétée en motif. */
export const NOISE_SIZE = 128

let noise: HTMLCanvasElement | null = null

/** Bruit en niveaux d'alpha (canvas) : le grain des effets. Généré une fois. */
export function noiseCanvas(): HTMLCanvasElement {
  if (noise) return noise
  noise = document.createElement('canvas')
  noise.width = NOISE_SIZE
  noise.height = NOISE_SIZE
  const ctx = noise.getContext('2d')
  if (ctx) {
    const image = ctx.createImageData(NOISE_SIZE, NOISE_SIZE)
    const data = image.data
    for (let i = 0; i < data.length; i += 4) {
      // Distribution creusée : la plupart des grains sont légers, quelques-uns profonds.
      const n = Math.random()
      data[i] = data[i + 1] = data[i + 2] = 0
      data[i + 3] = Math.round(n * n * 255)
    }
    ctx.putImageData(image, 0, 0)
  }
  return noise
}

let noiseUrl: string | null = null

/** Bruit gris opaque (data URL), pour le voile plein écran en lumière douce. */
export function noiseDataUrl(): string {
  if (noiseUrl) return noiseUrl
  const canvas = document.createElement('canvas')
  canvas.width = NOISE_SIZE
  canvas.height = NOISE_SIZE
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const image = ctx.createImageData(NOISE_SIZE, NOISE_SIZE)
    const data = image.data
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.round(Math.random() * 255)
      data[i] = data[i + 1] = data[i + 2] = v
      data[i + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
  }
  noiseUrl = canvas.toDataURL()
  return noiseUrl
}

/** Décalage pseudo-aléatoire du motif pour l'image `step`. */
function offset(step: number): [number, number] {
  let x = Math.imul(step ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return [(x >>> 0) % NOISE_SIZE, ((x >>> 0) >>> 8) % NOISE_SIZE]
}

const patterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>()

/**
 * Passe de grain sur un canvas d'effet, à appeler après son dessin : retire au
 * hasard une part de l'alpha, ce qui donne du grain aux dégradés. Un seul
 * `fillRect` par image ; sans effet si la portée n'est pas `effects`.
 */
export function grainPass(ctx: CanvasRenderingContext2D, now: number, dpr: number): void {
  const grain = store.read()
  if (grain.scope !== 'effects' || grain.intensity <= 0) return
  let pattern = patterns.get(ctx)
  if (pattern === undefined) {
    pattern = ctx.createPattern(noiseCanvas(), 'repeat')
    patterns.set(ctx, pattern)
  }
  if (!pattern) return
  const step = grain.fps > 0 ? Math.floor(now / (1000 / grain.fps)) : 0
  const [ox, oy] = offset(step)
  const scale = grain.size * dpr
  pattern.setTransform?.(new DOMMatrix([scale, 0, 0, scale, ox * scale, oy * scale]))
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'destination-out'
  ctx.globalAlpha = grain.intensity
  ctx.fillStyle = pattern
  // Sans lissage, un grain plus fin que le pixel garde tout son contraste.
  const smoothing = ctx.imageSmoothingEnabled
  ctx.imageSmoothingEnabled = false
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.imageSmoothingEnabled = smoothing
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}
