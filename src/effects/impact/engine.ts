import { range, seededRandom } from '@/lib/random'
import type { ImpactPalette, ImpactSprites } from './sprites'
import { buildImpactSprites } from './sprites'
import type { HitTier } from './tiers'

/**
 * Moteur de l'impact de frappe : un seul canvas, une seule boucle
 * `requestAnimationFrame`, démarrée au premier impact et arrêtée dès que le
 * dernier s'éteint. Les textures sont pré-rendues (`sprites.ts`) ; chaque image
 * ne fait que des `drawImage` additifs, et les particules vivent dans un pool
 * de taille fixe, recyclé sans allocation (aucun travail pour le ramasse-miettes).
 */

/** Qualité adaptée à la machine (voir `impactBudget`). */
export interface ImpactBudget {
  /** Plafond du ratio de pixels du canvas. */
  dprCap: number
  /** Facteur appliqué au nombre de particules (0–1). */
  particleScale: number
  /** Côté (px) des grandes textures pré-rendues. */
  resolution: number
  /** Impacts simultanés au plus : au-delà, le plus ancien cède sa place. */
  maxImpacts: number
  /** Taille du pool de particules. */
  maxParticles: number
}

export const IMPACT_BUDGETS = {
  high: { dprCap: 2, particleScale: 1, resolution: 256, maxImpacts: 4, maxParticles: 160 },
  balanced: { dprCap: 1.5, particleScale: 0.6, resolution: 192, maxImpacts: 3, maxParticles: 96 },
  low: { dprCap: 1, particleScale: 0.3, resolution: 128, maxImpacts: 2, maxParticles: 48 },
} as const satisfies Record<string, ImpactBudget>

export type ImpactQuality = keyof typeof IMPACT_BUDGETS

/**
 * Palier de qualité déduit d'indices statiques : nombre de cœurs et mémoire
 * (là où le navigateur la donne). Les machines modestes gardent la même
 * gradation, avec moins de particules et des textures plus petites.
 */
export function impactQuality(
  nav: Pick<Navigator, 'hardwareConcurrency'> & { deviceMemory?: number } = navigator,
): ImpactQuality {
  const cores = nav.hardwareConcurrency || 4
  const memory = nav.deviceMemory ?? 8
  if (cores <= 2 || memory <= 2) return 'low'
  if (cores <= 4 || memory <= 4) return 'balanced'
  return 'high'
}

export interface ImpactSpec {
  tier: HitTier
  /** Centre (px, repère du calque, sans la marge). */
  x: number
  y: number
  /** Diamètre du repère (px) : échelle de l'impact. */
  markerSize: number
  /** 0 → 1, monte avec la série : un peu plus grand, un peu plus de particules. */
  intensity: number
  seed: number
}

/** Durée de vie de chaque palier (ms) : la gradation se lit aussi dans la durée. */
export const IMPACT_DURATION_MS: Record<HitTier, number> = {
  spark: 420,
  slash: 540,
  nova: 720,
  surge: 880,
}

/** Rayon maximal atteint par un palier, en diamètres de repère (pour la marge du canvas). */
export const IMPACT_REACH = 5.2

interface Impact {
  tier: HitTier
  x: number
  y: number
  s: number
  k: number
  start: number
  rot: number
  variant: number
}

/** Particule recyclée : `sprite` est une texture de la feuille, `streak` l'étire dans sa course. */
interface Particle {
  sprite: HTMLCanvasElement
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  rot: number
  spin: number
  drag: number
  /** 0 : point ; 1 : traînée étirée selon la vitesse ; 2 : éclat qui tournoie (aspect feuille). */
  mode: 0 | 1 | 2
}

/* — Courbes — */
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t)
const outCubic = (t: number) => 1 - (1 - clamp01(t)) ** 3
const outExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * clamp01(t)))
const outBack = (t: number, overshoot = 1.9) => {
  const x = clamp01(t) - 1
  return 1 + (overshoot + 1) * x ** 3 + overshoot * x ** 2
}
/** 1 jusqu'à `from`, puis décroît jusqu'à 0 en `to`. */
const fade = (t: number, from: number, to: number, power = 1) =>
  t <= from ? 1 : t >= to ? 0 : (1 - (t - from) / (to - from)) ** power

export class HitImpactEngine {
  private readonly ctx: CanvasRenderingContext2D | null
  private sprites: ImpactSprites
  private impacts: Impact[] = []
  private readonly pool: Particle[]
  private live = 0
  private frame = 0
  private last = 0
  private dpr = 1
  private width = 0
  private height = 0
  private disposed = false

  private readonly canvas: HTMLCanvasElement
  private readonly budget: ImpactBudget
  /** Marge (px) du canvas autour du calque : les impacts peuvent déborder du manche. */
  private readonly bleed: number

  constructor(
    canvas: HTMLCanvasElement,
    palette: ImpactPalette,
    budget: ImpactBudget,
    bleed: number,
  ) {
    this.canvas = canvas
    this.budget = budget
    this.bleed = bleed
    this.ctx = canvas.getContext('2d')
    this.sprites = buildImpactSprites(palette, budget.resolution)
    const blank = this.sprites.dot.hot
    this.pool = Array.from({ length: budget.maxParticles }, () => ({
      sprite: blank,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 1,
      size: 1,
      rot: 0,
      spin: 0,
      drag: 0,
      mode: 0 as const,
    }))
  }

  /** Taille du calque (px, sans la marge). */
  resize(width: number, height: number): void {
    this.dpr = Math.min(this.budget.dprCap, window.devicePixelRatio || 1)
    this.width = width + this.bleed * 2
    this.height = height + this.bleed * 2
    this.canvas.width = Math.ceil(this.width * this.dpr)
    this.canvas.height = Math.ceil(this.height * this.dpr)
  }

  /** Change de couleurs (thème) : la feuille est régénérée, hors partie de préférence. */
  repaint(palette: ImpactPalette): void {
    this.sprites = buildImpactSprites(palette, this.budget.resolution)
  }

  play(spec: ImpactSpec, now = performance.now()): void {
    if (this.disposed) return
    const random = seededRandom(spec.seed)
    const k = clamp01(spec.intensity)
    const impact: Impact = {
      tier: spec.tier,
      x: spec.x + this.bleed,
      y: spec.y + this.bleed,
      s: spec.markerSize * (1 + 0.15 * k),
      k,
      start: now,
      rot: random() * Math.PI * 2,
      variant: Math.floor(random() * 6),
    }
    if (this.impacts.length >= this.budget.maxImpacts) this.impacts.shift()
    this.impacts.push(impact)
    this.emit(impact, random)
    if (!this.frame) {
      this.last = now
      this.frame = requestAnimationFrame(this.tick)
    }
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.impacts = []
    this.live = 0
  }

  /* — Particules — */

  private spawn(
    sprite: HTMLCanvasElement,
    x: number,
    y: number,
    angle: number,
    speed: number,
    life: number,
    size: number,
    mode: Particle['mode'],
    drag: number,
    spin = 0,
  ): void {
    if (this.live >= this.pool.length) return
    const p = this.pool[this.live++]
    p.sprite = sprite
    p.x = x
    p.y = y
    p.vx = Math.cos(angle) * speed
    p.vy = Math.sin(angle) * speed
    p.age = 0
    p.life = life
    p.size = size
    p.rot = angle
    p.spin = spin
    p.drag = drag
    p.mode = mode
  }

  /** Gerbe initiale de chaque palier : le nombre suit le palier, la série et la qualité. */
  private emit(impact: Impact, random: () => number): void {
    const { s, k, x, y } = impact
    const sp = this.sprites
    const n = (base: number, bonus: number) =>
      Math.round((base + bonus * k) * this.budget.particleScale)
    const ring = (count: number, from: number) =>
      Array.from({ length: count }, (_, i) => ({
        a: impact.rot + ((i + range(random, -0.4, 0.4)) / count) * Math.PI * 2,
        d: s * from * random(),
      }))

    switch (impact.tier) {
      case 'spark':
        for (const { a, d } of ring(n(6, 4), 0.3))
          this.spawn(
            sp.dot.spark,
            x + Math.cos(a) * d,
            y + Math.sin(a) * d,
            a,
            s * range(random, 4, 7),
            range(random, 0.28, 0.42),
            s * 0.5,
            1,
            4,
          )
        break
      case 'slash':
        for (const { a, d } of ring(n(9, 6), 0.4))
          this.spawn(
            sp.shard.slash,
            x + Math.cos(a) * d,
            y + Math.sin(a) * d,
            a,
            s * range(random, 5, 10),
            range(random, 0.4, 0.6),
            s * range(random, 0.45, 0.75),
            2,
            3.5,
            range(random, -14, 14),
          )
        for (const { a } of ring(n(4, 3), 0))
          this.spawn(
            sp.dot.hot,
            x,
            y,
            a,
            s * range(random, 6, 9),
            range(random, 0.25, 0.35),
            s * 0.45,
            1,
            5,
          )
        break
      case 'nova':
        for (const { a, d } of ring(n(10, 8), 1.2))
          this.spawn(
            sp.dot.nova,
            x + Math.cos(a) * d,
            y + Math.sin(a) * d,
            a,
            s * range(random, 1.5, 4.5),
            range(random, 0.5, 0.75),
            s * range(random, 0.5, 0.95),
            0,
            2.5,
          )
        for (const { a } of ring(n(8, 6), 0))
          this.spawn(
            sp.dot.hot,
            x,
            y,
            a,
            s * range(random, 8, 13),
            range(random, 0.3, 0.45),
            s * 0.5,
            1,
            5,
          )
        for (const { a, d } of ring(n(4, 4), 0.5))
          this.spawn(
            sp.shard.nova,
            x + Math.cos(a) * d,
            y + Math.sin(a) * d,
            a,
            s * range(random, 4, 7),
            range(random, 0.4, 0.55),
            s * 0.55,
            2,
            3,
            range(random, -10, 10),
          )
        break
      case 'surge':
        for (const { a, d } of ring(n(14, 10), 0.8))
          this.spawn(
            sp.dot.surge,
            x + Math.cos(a) * d,
            y + Math.sin(a) * d,
            a,
            s * range(random, 3, 9),
            range(random, 0.5, 0.85),
            s * range(random, 0.45, 1.05),
            0,
            2.2,
          )
        for (const { a } of ring(n(10, 8), 0))
          this.spawn(
            sp.dot.hot,
            x,
            y,
            a,
            s * range(random, 10, 17),
            range(random, 0.3, 0.5),
            s * 0.55,
            1,
            4.5,
          )
        break
    }
  }

  /* — Boucle — */

  private readonly tick = (now: number): void => {
    const ctx = this.ctx
    if (!ctx || this.disposed) return
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.globalCompositeOperation = 'lighter'

    // Impacts : chacun est une fonction pure du temps écoulé.
    let kept = 0
    for (const impact of this.impacts) {
      const t = now - impact.start
      if (t >= IMPACT_DURATION_MS[impact.tier]) continue
      this.impacts[kept++] = impact
      this.drawImpact(impact, Math.max(0, t))
    }
    this.impacts.length = kept

    // Particules : retrait par échange avec la dernière vivante, sans `splice`.
    for (let i = this.live - 1; i >= 0; i--) {
      const p = this.pool[i]
      p.age += dt
      if (p.age >= p.life) {
        const lastAlive = this.pool[--this.live]
        this.pool[this.live] = p
        this.pool[i] = lastAlive
        continue
      }
      const drag = Math.max(0, 1 - p.drag * dt)
      p.vx *= drag
      p.vy *= drag
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.rot += p.spin * dt
      this.drawParticle(p)
    }

    if (this.impacts.length === 0 && this.live === 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
      this.frame = 0
      return
    }
    this.frame = requestAnimationFrame(this.tick)
  }

  /** Recopie une texture centrée en (x, y), tournée et mise à l'échelle. */
  private blit(
    image: HTMLCanvasElement,
    x: number,
    y: number,
    w: number,
    h: number,
    rot: number,
    alpha: number,
  ): void {
    if (alpha <= 0.004 || w <= 0.5 || h <= 0.5) return
    const ctx = this.ctx!
    const d = this.dpr
    const c = Math.cos(rot) * d
    const s = Math.sin(rot) * d
    ctx.setTransform(c, s, -s, c, x * d, y * d)
    ctx.globalAlpha = alpha > 1 ? 1 : alpha
    ctx.drawImage(image, -w / 2, -h / 2, w, h)
  }

  private drawParticle(p: Particle): void {
    const t = p.age / p.life
    const alpha = (1 - t) ** 1.3
    if (p.mode === 1) {
      // Traînée : étirée selon la vitesse, elle s'amincit en ralentissant.
      const speed = Math.hypot(p.vx, p.vy)
      const length = p.size + speed * 0.045
      this.blit(p.sprite, p.x, p.y, length, p.size * 0.55, Math.atan2(p.vy, p.vx), alpha)
    } else if (p.mode === 2) {
      const size = p.size * (1 - 0.4 * t)
      this.blit(p.sprite, p.x, p.y, size, size, p.rot, alpha)
    } else {
      // Orbe : gonfle un peu, puis se résorbe.
      const size = p.size * (0.7 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.6)))
      this.blit(p.sprite, p.x, p.y, size, size, 0, alpha)
    }
  }

  private drawImpact(impact: Impact, t: number): void {
    const { x, y, s, k, rot, variant } = impact
    const sp = this.sprites
    switch (impact.tier) {
      case 'spark': {
        // Basique : un halo bref et une onde fine.
        const flash = s * (1.6 + 1.4 * outExpo(t / 160))
        this.blit(sp.dot.spark, x, y, flash, flash, 0, 0.9 * fade(t, 40, 280, 1.5))
        const wave = s * (1 + 2.2 * outCubic(t / 380))
        this.blit(sp.wave.spark, x, y, wave, wave, 0, 0.8 * fade(t, 0, 400, 2))
        break
      }
      case 'slash': {
        // La croix se tranche en deux coups, puis s'affine et s'éteint.
        const glow = s * (2.2 + 1.2 * outExpo(t / 140))
        this.blit(sp.dot.slash, x, y, glow, glow, 0, 0.85 * fade(t, 60, 360, 1.5))
        for (let i = 0; i < 2; i++) {
          const local = t - i * 45
          if (local <= 0) continue
          const length = s * (4 + 0.8 * k) * outExpo(local / 110)
          const thin = 1 - 0.7 * outCubic((local - 120) / 380)
          const angle = rot + (i === 0 ? Math.PI / 4 : -Math.PI / 4)
          this.blit(
            sp.blade,
            x,
            y,
            length,
            (length / 4) * thin * 1.3,
            angle,
            fade(local, 160, 480, 1.4),
          )
        }
        const pop = s * 3 * outBack(t / 150, 2.2)
        this.blit(sp.cross, x, y, pop, pop, rot + Math.PI / 4, fade(t, 120, 420))
        break
      }
      case 'nova': {
        // Étoile dorée qui éclate dans un anneau, sur fond de rayons.
        const flash = s * 4.2 * outExpo(t / 110)
        this.blit(sp.dot.hot, x, y, flash, flash, 0, fade(t, 30, 240, 1.6))
        const rays = s * (4 + 2.2 * outCubic(t / 300))
        this.blit(sp.rays.nova, x, y, rays, rays, rot + t * 0.0004, 0.75 * fade(t, 120, 620))
        const ring = s * (4.6 + 0.6 * k) * outBack(t / 230, 1.4)
        this.blit(sp.ring, x, y, ring, ring, 0, fade(t, 380, 720, 1.2))
        const star =
          s * (4.4 + 0.8 * k) * outBack(t / 140, 1.6) * (1 - 0.25 * outCubic((t - 200) / 500))
        this.blit(sp.star[variant % 2], x, y, star, star, rot + t * 0.0006, fade(t, 180, 600, 1.2))
        break
      }
      case 'surge': {
        // Déflagration : éclair, double onde de choc, nuage d'énergie qui tourbillonne.
        const flash = s * 5.4 * outExpo(t / 120)
        this.blit(sp.dot.hot, x, y, flash, flash, 0, fade(t, 40, 300, 1.4))
        for (let i = 0; i < 2; i++) {
          const local = t - i * 90
          if (local <= 0) continue
          const wave = s * (1.5 + (i === 0 ? 7.5 : 5) * outCubic(local / 440))
          this.blit(
            sp.wave.surge,
            x,
            y,
            wave,
            wave,
            0,
            (i === 0 ? 0.95 : 0.6) * fade(local, 0, 460, 1.5),
          )
        }
        const rays = s * (5 + 2.5 * outCubic(t / 320))
        this.blit(sp.rays.surge, x, y, rays, rays, rot - t * 0.0005, 0.9 * fade(t, 160, 720))
        const grow = outExpo(t / 300)
        const cloud = s * (2.4 + (3.4 + 0.6 * k) * grow)
        const cloudAlpha = fade(t, 320, 880, 1.3)
        this.blit(sp.plasma[variant % 3], x, y, cloud, cloud, rot + t * 0.0009, cloudAlpha)
        this.blit(
          sp.plasma[(variant + 1) % 3],
          x,
          y,
          cloud * 0.8,
          cloud * 0.8,
          -rot - t * 0.0013,
          0.7 * cloudAlpha,
        )
        break
      }
    }
  }
}
