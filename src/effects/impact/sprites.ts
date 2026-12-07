import { range, seededRandom } from '@/lib/random'

/**
 * Feuille de sprites de l'impact de frappe, générée une fois par jeu de
 * couleurs et par résolution : tout le coût des dégradés et des flous d'ombre
 * est payé au montage, jamais pendant une partie. Chaque image ne fait ensuite
 * que recopier ces textures (`drawImage`), en mode additif.
 *
 * Chaque sprite est carré (sauf la lame), centré, et son contenu utile tient
 * dans un disque de rayon `size / 2` : on le dessine à la taille voulue.
 */

import type { ResolvedImpactTuning } from './config'
import type { HitTier } from './tiers'

export type Rgb = readonly [number, number, number]

const rgba = ([r, g, b]: Rgb, a = 1) => `rgba(${r}, ${g}, ${b}, ${a})`

/** Mélange vers le blanc : les cœurs brûlent plus clair que leur couleur. */
const toward = ([r, g, b]: Rgb, [r2, g2, b2]: Rgb, t: number): Rgb => [
  Math.round(r + (r2 - r) * t),
  Math.round(g + (g2 - g) * t),
  Math.round(b + (b2 - b) * t),
]

function surface(width: number, height = width) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const ctx = canvas.getContext('2d')
  return { canvas, ctx }
}

function renderDot(color: Rgb, hot: Rgb, size: number): HTMLCanvasElement {
  const { canvas, ctx } = surface(size)
  if (!ctx) return canvas
  const c = size / 2
  const g = ctx.createRadialGradient(c, c, 0, c, c, c)
  g.addColorStop(0, rgba(toward(color, hot, 0.85)))
  g.addColorStop(0.22, rgba(toward(color, hot, 0.35), 0.95))
  g.addColorStop(0.5, rgba(color, 0.4))
  g.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return canvas
}

/** Anneau : liseré clair sur un halo coloré. `thickness` en fraction du rayon. */
function renderRing(color: Rgb, hot: Rgb, size: number, thickness: number): HTMLCanvasElement {
  const { canvas, ctx } = surface(size)
  if (!ctx) return canvas
  const c = size / 2
  const glow = size * 0.06
  const r = c - glow * 1.6
  ctx.lineWidth = Math.max(1, r * thickness)
  ctx.strokeStyle = rgba(color, 0.9)
  ctx.shadowColor = rgba(color)
  ctx.shadowBlur = glow
  for (let i = 0; i < 2; i++) {
    ctx.beginPath()
    ctx.arc(c, c, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.shadowBlur = glow * 0.4
  ctx.lineWidth = Math.max(1, r * thickness * 0.35)
  ctx.strokeStyle = rgba(toward(color, hot, 0.7))
  ctx.beginPath()
  ctx.arc(c, c, r, 0, Math.PI * 2)
  ctx.stroke()
  return canvas
}

/** Lame en losange effilé, cœur blanc : la branche d'une croix ou une traînée. */
function renderBlade(color: Rgb, hot: Rgb, size: number): HTMLCanvasElement {
  const width = size
  const height = size / 4
  const { canvas, ctx } = surface(width, height)
  if (!ctx) return canvas
  const pad = height * 0.3
  const cy = height / 2
  const shape = (half: number) => {
    ctx.beginPath()
    ctx.moveTo(pad, cy)
    ctx.quadraticCurveTo(width * 0.42, cy - half, width / 2, cy - half)
    ctx.quadraticCurveTo(width * 0.58, cy - half, width - pad, cy)
    ctx.quadraticCurveTo(width * 0.58, cy + half, width / 2, cy + half)
    ctx.quadraticCurveTo(width * 0.42, cy + half, pad, cy)
    ctx.fill()
  }
  ctx.shadowColor = rgba(color)
  ctx.shadowBlur = pad
  ctx.fillStyle = rgba(color, 0.85)
  shape(height / 2 - pad)
  ctx.shadowBlur = pad * 0.5
  ctx.fillStyle = rgba(toward(color, hot, 0.85))
  shape((height / 2 - pad) * 0.45)
  return canvas
}

/**
 * Étoile à pointes : longues aiguilles irrégulières (l'éclat doré) ou quatre
 * branches nettes (la croix lumineuse), cœur blanc.
 */
function renderStar(
  color: Rgb,
  hot: Rgb,
  size: number,
  seed: number,
  spikes: number,
  jitter: number,
): HTMLCanvasElement {
  const { canvas, ctx } = surface(size)
  if (!ctx) return canvas
  const random = seededRandom(seed)
  const c = size / 2
  const maxR = c * 0.96
  ctx.globalCompositeOperation = 'lighter'
  ctx.shadowColor = rgba(color)
  ctx.shadowBlur = size * 0.03
  const turn = random() * Math.PI
  for (let i = 0; i < spikes; i++) {
    const a = turn + (i / spikes) * Math.PI * 2 + range(random, -jitter, jitter) * 0.4
    const major = jitter === 0 || i % 2 === 0
    const length = maxR * (major ? range(random, 0.78, 1) : range(random, 0.4, 0.7))
    const base = size * (major ? 0.028 : 0.018) * range(random, 0.8, 1.2)
    const tipX = c + Math.cos(a) * length
    const tipY = c + Math.sin(a) * length
    const nx = -Math.sin(a) * base
    const ny = Math.cos(a) * base
    const g = ctx.createLinearGradient(c, c, tipX, tipY)
    g.addColorStop(0, rgba(hot))
    g.addColorStop(0.35, rgba(toward(color, hot, 0.5)))
    g.addColorStop(1, rgba(color, 0))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(c + nx, c + ny)
    ctx.lineTo(tipX, tipY)
    ctx.lineTo(c - nx, c - ny)
    ctx.closePath()
    ctx.fill()
  }
  // Petites aiguilles brisées entre les grandes : l'éclat a du grain.
  ctx.shadowBlur = 0
  const splinters = Math.round(spikes * 1.5 * jitter)
  for (let i = 0; i < splinters; i++) {
    const a = random() * Math.PI * 2
    const from = maxR * range(random, 0.12, 0.3)
    const to = from + maxR * range(random, 0.1, 0.3)
    ctx.strokeStyle = rgba(toward(color, hot, 0.4), 0.8)
    ctx.lineWidth = size * 0.006
    ctx.beginPath()
    ctx.moveTo(c + Math.cos(a) * from, c + Math.sin(a) * from)
    ctx.lineTo(c + Math.cos(a) * to, c + Math.sin(a) * to)
    ctx.stroke()
  }
  const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.34)
  core.addColorStop(0, rgba(hot))
  core.addColorStop(0.35, rgba(toward(color, hot, 0.6), 0.9))
  core.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = core
  ctx.fillRect(0, 0, size, size)
  return canvas
}

/** Rayons fins, de longueurs inégales, qui partent du centre. */
function renderRays(color: Rgb, size: number, seed: number, count: number): HTMLCanvasElement {
  const { canvas, ctx } = surface(size)
  if (!ctx) return canvas
  const random = seededRandom(seed)
  const c = size / 2
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + range(random, -0.08, 0.08)
    const from = c * range(random, 0.15, 0.3)
    const to = c * range(random, 0.55, 0.98)
    const g = ctx.createLinearGradient(
      c + Math.cos(a) * from,
      c + Math.sin(a) * from,
      c + Math.cos(a) * to,
      c + Math.sin(a) * to,
    )
    g.addColorStop(0, rgba(color, 0))
    g.addColorStop(0.25, rgba(color, 0.75))
    g.addColorStop(1, rgba(color, 0))
    ctx.strokeStyle = g
    ctx.lineWidth = size * range(random, 0.004, 0.011)
    ctx.beginPath()
    ctx.moveTo(c + Math.cos(a) * from, c + Math.sin(a) * from)
    ctx.lineTo(c + Math.cos(a) * to, c + Math.sin(a) * to)
    ctx.stroke()
  }
  return canvas
}

/**
 * Nuage d'énergie : une couronne déchiquetée de bulles lumineuses, des lambeaux
 * qui s'en échappent, un cœur plus sombre. C'est la pièce maîtresse du coup critique.
 */
function renderPlasma(color: Rgb, hot: Rgb, size: number, seed: number): HTMLCanvasElement {
  const { canvas, ctx } = surface(size)
  if (!ctx) return canvas
  const random = seededRandom(seed)
  const c = size / 2
  const R = c * 0.56
  const puff = (x: number, y: number, r: number, tint: Rgb, alpha: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, rgba(tint, alpha))
    g.addColorStop(0.55, rgba(tint, alpha * 0.55))
    g.addColorStop(1, rgba(tint, 0))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'lighter'
  // Halo large et diffus.
  puff(c, c, c * 0.95, color, 0.35)
  // Couronne : bulles irrégulières sur un anneau bruité.
  const lobes = 5 + Math.floor(random() * 3)
  const phase = random() * Math.PI * 2
  for (let i = 0; i < 70; i++) {
    const a = random() * Math.PI * 2
    const wobble = 1 + 0.22 * Math.sin(a * lobes + phase) + range(random, -0.12, 0.12)
    const d = R * wobble
    const r = c * range(random, 0.06, 0.17)
    const tint = toward(color, hot, range(random, 0.35, 0.9))
    puff(c + Math.cos(a) * d, c + Math.sin(a) * d, r, tint, range(random, 0.35, 0.7))
  }
  // Lambeaux arrachés vers l'extérieur.
  for (let i = 0; i < 16; i++) {
    const a = random() * Math.PI * 2
    const d = R * range(random, 1.2, 1.6)
    puff(c + Math.cos(a) * d, c + Math.sin(a) * d, c * range(random, 0.03, 0.07), hot, 0.8)
  }
  // Cœur évidé : le centre reste plus sombre que la couronne, comme une onde qui se creuse.
  ctx.globalCompositeOperation = 'destination-out'
  const hole = ctx.createRadialGradient(c, c, 0, c, c, R * 0.85)
  hole.addColorStop(0, 'rgba(0, 0, 0, 0.75)')
  hole.addColorStop(0.6, 'rgba(0, 0, 0, 0.4)')
  hole.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = hole
  ctx.fillRect(0, 0, size, size)
  return canvas
}

/** Éclat en feuille : deux arcs, cœur clair. */
function renderShard(color: Rgb, hot: Rgb, size: number): HTMLCanvasElement {
  const { canvas, ctx } = surface(size)
  if (!ctx) return canvas
  const c = size / 2
  const w = size * 0.2
  ctx.shadowColor = rgba(color)
  ctx.shadowBlur = size * 0.12
  const g = ctx.createLinearGradient(c, size * 0.1, c, size * 0.9)
  g.addColorStop(0, rgba(toward(color, hot, 0.8)))
  g.addColorStop(1, rgba(color, 0.9))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(c, size * 0.12)
  ctx.quadraticCurveTo(c + w, c, c, size * 0.88)
  ctx.quadraticCurveTo(c - w, c, c, size * 0.12)
  ctx.fill()
  return canvas
}

export function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.replace('#', ''), 16)
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [255, 255, 255]
}

/** Textures d'un palier ; chacune n'existe que si le palier s'en sert. */
export interface TierSprites {
  glow: HTMLCanvasElement
  hot: HTMLCanvasElement
  ring: HTMLCanvasElement
  /** Étoile : quatre branches (croix) ou aiguilles irrégulières (nova). */
  star: HTMLCanvasElement | null
  blade: HTMLCanvasElement | null
  rays: HTMLCanvasElement | null
  plasma: HTMLCanvasElement[]
  shard: HTMLCanvasElement | null
}

const cache = new Map<string, TierSprites>()
/** Au-delà, le cache est vidé : seul le lab, en réglant, produit autant de variantes. */
const CACHE_LIMIT = 48

/**
 * Textures d'un palier pour des réglages donnés, générées à la première
 * demande puis gardées en cache : en partie, les réglages ne changent pas, et
 * chaque frappe ne fait que recopier des textures déjà prêtes.
 */
export function tierSprites(
  tier: HitTier,
  tuning: ResolvedImpactTuning,
  resolution: number,
): TierSprites {
  const shapeRays = tier === 'spark' ? 0 : tuning.rays
  const key = [
    tier,
    tuning.color,
    tuning.core,
    tuning.ringWidth,
    shapeRays,
    tuning.variant,
    resolution,
  ].join('|')
  const hit = cache.get(key)
  if (hit) return hit
  if (cache.size >= CACHE_LIMIT) cache.clear()

  const color = hexToRgb(tuning.color)
  const hot = hexToRgb(tuning.core)
  const big = Math.round(resolution)
  const dotSize = Math.max(24, Math.round(resolution / 5))
  const shardSize = Math.max(32, Math.round(resolution / 4))
  const width = (base: number) => base * tuning.ringWidth
  const seed = 17 + tuning.variant * 31
  const sprites: TierSprites = {
    glow: renderDot(color, hot, dotSize),
    hot: renderDot(hot, hot, dotSize),
    ring: renderRing(
      color,
      hot,
      big,
      width(tier === 'nova' ? 0.07 : tier === 'surge' ? 0.035 : 0.05),
    ),
    star: null,
    blade: null,
    rays: null,
    plasma: [],
    shard: null,
  }
  switch (tier) {
    case 'slash':
      sprites.star = renderStar(color, hot, big, seed, 4, 0)
      sprites.blade = renderBlade(color, hot, big)
      sprites.shard = renderShard(color, hot, shardSize)
      break
    case 'nova':
      sprites.star = renderStar(color, hot, big, seed, tuning.rays, 1)
      sprites.rays = renderRays(color, big, seed + 3, tuning.rays * 2 + 4)
      sprites.shard = renderShard(color, hot, shardSize)
      break
    case 'surge':
      sprites.rays = renderRays(color, big, seed + 5, tuning.rays)
      sprites.plasma = [0, 1].map((i) => renderPlasma(color, hot, big, seed * 7 + i * 101))
      break
  }
  cache.set(key, sprites)
  return sprites
}
