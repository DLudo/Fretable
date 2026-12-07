import { useSyncExternalStore } from 'react'

import { createStoredState } from '@/lib/stored-state'

/**
 * Grain : un bruit fin posé sur les dégradés pour un rendu plus organique.
 *
 * Une seule petite texture de bruit, générée une fois, décalée au hasard à
 * chaque image (aucun filtre SVG `feTurbulence`, trop coûteux). Deux portées :
 * - `effects` : le grain ronge les canvas d'effets (impacts, aura) en
 *   `destination-out` ; il ne touche que ce qui est dessiné, sans calque en plus.
 *   Un masque de luminance (calculé sur une copie réduite du canvas) l'efface
 *   sur les blancs au-delà d'un seuil, avec un fondu réglable ;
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
  /** Luminance (0 → 1) au-delà de laquelle le grain s'efface ; 1 : jamais. */
  whiteThreshold: number
  /** Largeur du fondu autour du seuil (en luminance). */
  feather: number
}

export const DEFAULT_GRAIN: GrainSettings = {
  scope: 'effects',
  intensity: 0.58,
  size: 1.05,
  fps: 0,
  whiteThreshold: 0.46,
  feather: 0.15,
}

export const GRAIN_RANGES = {
  intensity: { min: 0, max: 1, step: 0.01, label: 'Intensité' },
  size: { min: 0.25, max: 4, step: 0.05, label: 'Taille du grain' },
  fps: { min: 0, max: 30, step: 1, label: 'Vitesse (renouvellements par seconde)' },
  whiteThreshold: { min: 0.2, max: 1, step: 0.01, label: 'Seuil des blancs (1 : aucun masque)' },
  feather: { min: 0, max: 0.5, step: 0.01, label: 'Adoucissement du seuil' },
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
    whiteThreshold: clamp(
      r.whiteThreshold,
      GRAIN_RANGES.whiteThreshold,
      DEFAULT_GRAIN.whiteThreshold,
    ),
    feather: clamp(r.feather, GRAIN_RANGES.feather, DEFAULT_GRAIN.feather),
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

/**
 * Part du grain conservée (0 → 1) selon la luminance de ce qui est dessous :
 * entière sous `threshold - feather`, nulle au-delà de `threshold + feather`,
 * en fondu lissé entre les deux. Un seuil à 1 désactive le masque.
 */
export function whiteMask(luminance: number, threshold: number, feather: number): number {
  if (threshold >= 1) return 1
  const lo = threshold - feather
  const hi = threshold + feather
  if (luminance <= lo) return 1
  if (luminance >= hi) return 0
  const t = (luminance - lo) / (hi - lo)
  return 1 - t * t * (3 - 2 * t)
}

/** Côté maximal (px) de la copie réduite qui sert à mesurer la luminance. */
const MASK_MAX = 160
/** Réduction visée : une mesure pour 8 × 8 pixels de l'effet. */
const MASK_CELL = 8

interface GrainSurface {
  pattern: CanvasPattern | null
  /** Copie réduite de l'effet, lue pour la luminance. */
  probe?: CanvasRenderingContext2D | null
  /** Masque réduit (alpha = part de grain conservée). */
  mask?: CanvasRenderingContext2D | null
  /** Grain masqué, à la taille de l'effet. */
  layer?: CanvasRenderingContext2D | null
  image?: ImageData
}

const surfaces = new WeakMap<CanvasRenderingContext2D, GrainSurface>()

function scratch(width: number, height: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')
}

function fit(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  if (ctx.canvas.width !== width) ctx.canvas.width = width
  if (ctx.canvas.height !== height) ctx.canvas.height = height
}

/**
 * Passe de grain sur un canvas d'effet, à appeler après son dessin : retire au
 * hasard une part de l'alpha, ce qui donne du grain aux dégradés. Sans masque
 * des blancs, un seul `fillRect` par image ; avec, l'effet est d'abord réduit
 * (≈ 1/8) pour mesurer sa luminance, et le masque agrandi avec lissage donne
 * le fondu. Sans effet si la portée n'est pas `effects`.
 */
export function grainPass(ctx: CanvasRenderingContext2D, now: number, dpr: number): void {
  const grain = store.read()
  if (grain.scope !== 'effects' || grain.intensity <= 0) return
  let surface = surfaces.get(ctx)
  if (surface === undefined) {
    surface = { pattern: ctx.createPattern(noiseCanvas(), 'repeat') }
    surfaces.set(ctx, surface)
  }
  const pattern = surface.pattern
  if (!pattern) return
  const { width, height } = ctx.canvas
  if (width === 0 || height === 0) return
  const step = grain.fps > 0 ? Math.floor(now / (1000 / grain.fps)) : 0
  const [ox, oy] = offset(step)
  const scale = grain.size * dpr
  pattern.setTransform?.(new DOMMatrix([scale, 0, 0, scale, ox * scale, oy * scale]))

  const masked = grain.whiteThreshold < 1 && maskedLayer(ctx, surface, grain, pattern)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'destination-out'
  ctx.globalAlpha = grain.intensity
  if (masked && surface.layer) {
    ctx.drawImage(surface.layer.canvas, 0, 0)
  } else {
    ctx.fillStyle = pattern
    // Sans lissage, un grain plus fin que le pixel garde tout son contraste.
    const smoothing = ctx.imageSmoothingEnabled
    ctx.imageSmoothingEnabled = false
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingEnabled = smoothing
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

/** Prépare dans `surface.layer` le grain atténué sur les blancs de l'effet. */
function maskedLayer(
  ctx: CanvasRenderingContext2D,
  surface: GrainSurface,
  grain: GrainSettings,
  pattern: CanvasPattern,
): boolean {
  const { width, height } = ctx.canvas
  const ratio = Math.min(1 / MASK_CELL, MASK_MAX / Math.max(width, height))
  const w = Math.max(1, Math.round(width * ratio))
  const h = Math.max(1, Math.round(height * ratio))
  surface.probe ??= scratch(w, h)
  surface.mask ??= scratch(w, h)
  surface.layer ??= scratch(width, height)
  const { probe, mask, layer } = surface
  if (!probe || !mask || !layer) return false
  fit(probe, w, h)
  fit(mask, w, h)
  fit(layer, width, height)

  // 1. Luminance de l'effet, mesurée sur une copie réduite.
  probe.clearRect(0, 0, w, h)
  probe.imageSmoothingEnabled = true
  probe.drawImage(ctx.canvas, 0, 0, w, h)
  const src = probe.getImageData(0, 0, w, h).data
  if (!surface.image || surface.image.width !== w || surface.image.height !== h) {
    surface.image = mask.createImageData(w, h)
  }
  const out = surface.image.data
  for (let i = 0; i < src.length; i += 4) {
    // Luminance perçue sur fond sombre : couleur pondérée par l'opacité.
    const lum =
      ((0.2126 * src[i] + 0.7152 * src[i + 1] + 0.0722 * src[i + 2]) / 255) * (src[i + 3] / 255)
    out[i + 3] = Math.round(255 * whiteMask(lum, grain.whiteThreshold, grain.feather))
  }
  mask.putImageData(surface.image, 0, 0)

  // 2. Grain plein cadre, puis gardé seulement là où le masque le permet.
  layer.globalCompositeOperation = 'copy'
  layer.imageSmoothingEnabled = false
  layer.fillStyle = pattern
  layer.fillRect(0, 0, width, height)
  layer.globalCompositeOperation = 'destination-in'
  layer.imageSmoothingEnabled = true
  layer.imageSmoothingQuality = 'high'
  layer.drawImage(mask.canvas, 0, 0, width, height)
  layer.globalCompositeOperation = 'source-over'
  return true
}
