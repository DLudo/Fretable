import { range, seededRandom } from '@/lib/random'
import { grainPass } from '../grain'
import type { ImpactEase, ResolvedImpactTuning } from './config'
import { tierSprites, type TierSprites } from './sprites'
import type { HitTier } from './tiers'

/**
 * Rendu d'un impact de frappe sur son propre petit canvas : une boucle
 * `requestAnimationFrame` qui s'arrête d'elle-même à la fin. Les textures sont
 * générées une fois puis mises en cache (`sprites.ts`) ; chaque image ne fait
 * que des `drawImage` additifs, et les particules vivent dans un tableau
 * alloué une fois, sans `splice` (rien pour le ramasse-miettes).
 */

/** Qualité adaptée à la machine (voir `impactQuality`). */
export interface ImpactBudget {
  /** Plafond du ratio de pixels du canvas. */
  dprCap: number
  /** Facteur appliqué au nombre de particules (0–1). */
  particleScale: number
  /** Côté (px) des grandes textures. */
  resolution: number
}

export const IMPACT_BUDGETS = {
  high: { dprCap: 2, particleScale: 1, resolution: 256 },
  balanced: { dprCap: 1.5, particleScale: 0.6, resolution: 192 },
  low: { dprCap: 1, particleScale: 0.3, resolution: 128 },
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

/** Étirement (px) par px/s de vitesse, à flou 1. */
const BLUR_PX_PER_SPEED = 0.03
/** Retard (ms) de l'écho des anneaux, à flou 1. */
const BLUR_ECHO_MS = 28

/** Durée nominale de chaque palier (ms, à vitesse 1) : la gradation se lit aussi dans la durée. */
export const IMPACT_DURATION_MS: Record<HitTier, number> = {
  spark: 420,
  slash: 540,
  nova: 720,
  surge: 880,
}

/** Rayon maximal atteint à taille 1, en diamètres de repère (marge du canvas). */
export const IMPACT_REACH = 4

/** Durée réelle (ms) d'un impact, vitesse comprise. */
export function impactDurationMs(tier: HitTier, tuning: Pick<ResolvedImpactTuning, 'speed'>) {
  return IMPACT_DURATION_MS[tier] / Math.max(0.05, tuning.speed)
}

/** Demi-côté (px) du canvas d'un impact. */
export function impactHalfExtent(markerSize: number, tuning: ResolvedImpactTuning): number {
  const shape = Math.max(tuning.ringSize, tuning.lineLength, tuning.spread * 0.8, 1)
  return Math.ceil(markerSize * tuning.scale * IMPACT_REACH * shape * 1.15)
}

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
  /** 0 : orbe ; 1 : traînée étirée selon la vitesse ; 2 : éclat qui tournoie. */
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

/** Courbes de croissance proposées au réglage (voir `ImpactEase`). */
export const EASINGS: Record<ImpactEase, (t: number, overshoot: number) => number> = {
  linear: (t) => clamp01(t),
  outSine: (t) => Math.sin((clamp01(t) * Math.PI) / 2),
  outCubic: (t) => outCubic(t),
  outQuart: (t) => 1 - (1 - clamp01(t)) ** 4,
  outExpo: (t) => outExpo(t),
  outBack: (t, overshoot) => outBack(t, overshoot),
}

export interface ImpactOptions {
  tier: HitTier
  tuning: ResolvedImpactTuning
  /** Diamètre du repère (px) : échelle de l'impact. */
  markerSize: number
  /** 0 → 1, monte avec la série : un peu plus grand, un peu plus de particules. */
  intensity: number
  seed: number
  budget: ImpactBudget
  /** Cadence (i/s) ; 0 ou absente : celle de l'écran. */
  fps?: number
}

export class ImpactRenderer {
  private readonly ctx: CanvasRenderingContext2D | null
  private readonly canvas: HTMLCanvasElement
  private readonly sprites: TierSprites
  private readonly particles: Particle[] = []
  private readonly tier: HitTier
  private readonly tuning: ResolvedImpactTuning
  private readonly onDone: () => void
  /** Échelle (px), intensité, rotation, centre du canvas (px), ratio de pixels. */
  private readonly s: number
  private readonly k: number
  private readonly rot: number
  private readonly c: number
  private readonly dpr: number
  private frame = 0
  private start = 0
  private last = 0
  /** Intervalle minimal entre deux images dessinées (ms) ; 0 : chaque image de l'écran. */
  private readonly interval: number
  /** La première image se dessine sans attendre l'échéance. */
  private drawn = false

  constructor(canvas: HTMLCanvasElement, options: ImpactOptions, onDone: () => void) {
    const { tier, tuning, markerSize, intensity, seed, budget, fps = 0 } = options
    this.interval = fps > 0 ? 1000 / fps : 0
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.tier = tier
    this.tuning = tuning
    this.onDone = onDone
    this.k = clamp01(intensity)
    this.s = markerSize * tuning.scale * (1 + 0.15 * this.k)
    this.c = impactHalfExtent(markerSize, tuning)
    this.dpr = Math.min(budget.dprCap, window.devicePixelRatio || 1)
    canvas.width = Math.ceil(this.c * 2 * this.dpr)
    canvas.height = Math.ceil(this.c * 2 * this.dpr)
    this.sprites = tierSprites(tier, tuning, budget.resolution)
    const random = seededRandom(seed)
    this.rot = random() * Math.PI * 2 + tuning.twist
    this.emit(random, budget.particleScale)
  }

  /** Demi-côté du canvas (px CSS). */
  get halfExtent(): number {
    return this.c
  }

  play(now = performance.now()): void {
    this.start = now
    this.last = now
    this.frame = requestAnimationFrame(this.tick)
  }

  dispose(): void {
    cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  /* — Particules — */

  private spawn(
    sprite: HTMLCanvasElement | null,
    angle: number,
    from: number,
    speed: number,
    life: number,
    size: number,
    mode: Particle['mode'],
    drag: number,
    spin = 0,
  ): void {
    if (!sprite) return
    const v = speed * this.tuning.spread
    this.particles.push({
      sprite,
      x: this.c + Math.cos(angle) * from,
      y: this.c + Math.sin(angle) * from,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v,
      age: 0,
      life,
      size,
      rot: angle,
      spin,
      drag,
      mode,
    })
  }

  /** Gerbe initiale : le nombre suit le palier, la complexité, la série et la qualité. */
  private emit(random: () => number, quality: number): void {
    const { s, k, rot } = this
    const sp = this.sprites
    const n = (base: number, bonus: number) =>
      Math.round((base + bonus * k) * quality * this.tuning.complexity)
    const around = (count: number, each: (angle: number) => void) => {
      for (let i = 0; i < count; i++)
        each(rot + ((i + range(random, -0.4, 0.4)) / Math.max(1, count)) * Math.PI * 2)
    }
    switch (this.tier) {
      case 'spark':
        around(n(6, 4), (a) =>
          this.spawn(
            sp.glow,
            a,
            s * 0.3 * random(),
            s * range(random, 4, 7),
            range(random, 0.28, 0.42),
            s * 0.5,
            1,
            4,
          ),
        )
        break
      case 'slash':
        around(n(9, 6), (a) =>
          this.spawn(
            sp.shard,
            a,
            s * 0.4 * random(),
            s * range(random, 5, 10),
            range(random, 0.4, 0.6),
            s * range(random, 0.45, 0.75),
            2,
            3.5,
            range(random, -14, 14),
          ),
        )
        around(n(4, 3), (a) =>
          this.spawn(
            sp.hot,
            a,
            0,
            s * range(random, 6, 9),
            range(random, 0.25, 0.35),
            s * 0.45,
            1,
            5,
          ),
        )
        break
      case 'nova':
        around(n(10, 8), (a) =>
          this.spawn(
            sp.glow,
            a,
            s * 1.2 * random(),
            s * range(random, 1.5, 4.5),
            range(random, 0.5, 0.75),
            s * range(random, 0.5, 0.95),
            0,
            2.5,
          ),
        )
        around(n(8, 6), (a) =>
          this.spawn(
            sp.hot,
            a,
            0,
            s * range(random, 8, 13),
            range(random, 0.3, 0.45),
            s * 0.5,
            1,
            5,
          ),
        )
        around(n(4, 4), (a) =>
          this.spawn(
            sp.shard,
            a,
            s * 0.5 * random(),
            s * range(random, 4, 7),
            range(random, 0.4, 0.55),
            s * 0.55,
            2,
            3,
            range(random, -10, 10),
          ),
        )
        break
      case 'surge':
        around(n(14, 10), (a) =>
          this.spawn(
            sp.glow,
            a,
            s * 0.8 * random(),
            s * range(random, 3, 9),
            range(random, 0.5, 0.85),
            s * range(random, 0.45, 1.05),
            0,
            2.2,
          ),
        )
        around(n(10, 8), (a) =>
          this.spawn(
            sp.hot,
            a,
            0,
            s * range(random, 10, 17),
            range(random, 0.3, 0.5),
            s * 0.55,
            1,
            4.5,
          ),
        )
        break
    }
  }

  /* — Boucle — */

  private readonly tick = (now: number): void => {
    const ctx = this.ctx
    if (!ctx) {
      this.onDone()
      return
    }
    // Cadence imposée : on saute les images de l'écran jusqu'à la prochaine échéance.
    if (this.interval > 0 && now - this.last < this.interval - 1 && this.drawn) {
      this.frame = requestAnimationFrame(this.tick)
      return
    }
    const speed = this.tuning.speed
    const maxStep = Math.max(0.05, (this.interval * 1.5) / 1000)
    const dt = Math.min(maxStep, (now - this.last) / 1000) * speed
    // Cadence régulière : l'échéance avance d'un intervalle, sans dériver avec l'écran.
    this.last =
      this.interval > 0 && now - this.last < this.interval * 2 && this.drawn
        ? this.last + this.interval
        : now
    this.drawn = true
    // Temps ramené à la vitesse nominale : les courbes ci-dessous sont écrites à vitesse 1.
    const t = Math.max(0, (now - this.start) * speed)

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.globalCompositeOperation = 'lighter'

    const shapeAlive = t < IMPACT_DURATION_MS[this.tier]
    if (shapeAlive) this.drawShape(t)

    let alive = 0
    for (const p of this.particles) {
      if (p.age >= p.life) continue
      p.age += dt
      if (p.age >= p.life) continue
      alive++
      const drag = Math.max(0, 1 - p.drag * dt)
      p.vx *= drag
      p.vy *= drag
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.rot += p.spin * dt
      this.drawParticle(p)
    }

    grainPass(ctx, now, this.dpr)

    if (!shapeAlive && alive === 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
      this.frame = 0
      this.onDone()
      return
    }
    this.frame = requestAnimationFrame(this.tick)
  }

  /** Recopie une texture centrée en (x, y), tournée et mise à l'échelle. */
  private blit(
    image: HTMLCanvasElement | null | undefined,
    x: number,
    y: number,
    w: number,
    h: number,
    rot: number,
    alpha: number,
  ): void {
    if (!image || alpha <= 0.004 || w <= 0.5 || h <= 0.5) return
    const ctx = this.ctx!
    const d = this.dpr
    const c = Math.cos(rot) * d
    const s = Math.sin(rot) * d
    ctx.setTransform(c, s, -s, c, x * d, y * d)
    ctx.globalAlpha = alpha > 1 ? 1 : alpha
    ctx.drawImage(image, -w / 2, -h / 2, w, h)
  }

  /** Étirement (px) dû à la vitesse : le flou de mouvement, sans multi-échantillonnage. */
  private smear(speed: number): number {
    return speed * BLUR_PX_PER_SPEED * this.tuning.motionBlur
  }

  private drawParticle(p: Particle): void {
    const t = p.age / p.life
    const alpha = (1 - t) ** 1.3
    const speed = Math.hypot(p.vx, p.vy)
    const heading = Math.atan2(p.vy, p.vx)
    const smear = this.smear(speed)
    if (p.mode === 1) {
      // Traînée : étirée selon la vitesse, elle s'amincit en ralentissant.
      const length = p.size + speed * 0.045 + smear
      this.blit(p.sprite, p.x, p.y, length, p.size * 0.55, heading, alpha)
    } else if (p.mode === 2) {
      // Éclat : tant qu'il file, il s'aligne sur sa course et s'étire ; ralenti, il tournoie.
      const size = p.size * (1 - 0.4 * t)
      const stretch = smear / Math.max(1, size)
      const rot = stretch > 0.2 ? heading + Math.PI / 2 : p.rot
      this.blit(p.sprite, p.x, p.y, size, size + smear, rot, alpha / (1 + 0.3 * stretch))
    } else {
      // Orbe : gonfle un peu, puis se résorbe ; étiré, il s'atténue un peu (même énergie).
      const size = p.size * (0.7 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.6)))
      const stretch = smear / Math.max(1, size)
      this.blit(p.sprite, p.x, p.y, size + smear, size, heading, alpha / (1 + 0.3 * stretch))
    }
  }

  /**
   * Anneau ou onde qui s'étend : à la forme s'ajoute un écho, à la taille
   * qu'elle avait un instant plus tôt (d'autant plus tôt que le flou est fort),
   * qui étire visuellement l'anneau vers l'intérieur pendant sa course.
   */
  private blitGrowing(
    image: HTMLCanvasElement | null | undefined,
    sizeAt: (t: number) => number,
    t: number,
    rot: number,
    alpha: number,
  ): void {
    const size = sizeAt(t)
    this.blit(image, this.c, this.c, size, size, rot, alpha)
    const blur = this.tuning.motionBlur
    if (blur <= 0) return
    const lag = Math.min(t, BLUR_ECHO_MS * blur)
    const echo = sizeAt(t - lag)
    // Écho visible seulement si l'anneau bouge vraiment (≥ 2 px d'écart).
    if (size - echo < 2) return
    this.blit(image, this.c, this.c, echo, echo, rot, alpha * 0.4)
    const mid = (size + echo) / 2
    this.blit(image, this.c, this.c, mid, mid, rot, alpha * 0.55)
  }

  /**
   * Croissance d'un élément, de 0 à 1 (courbe réglable). Elle dure `burst` ms
   * à `growthSpan` 0 (éclatement, puis la forme se fige), et va jusqu'à la fin
   * de son fondu (`end`) à `growthSpan` 1 : la forme grandit tant qu'elle s'efface.
   */
  private grow(t: number, burst: number, end: number): number {
    const { ease, overshoot, growthSpan } = this.tuning
    const span = burst + (Math.max(burst, end) - burst) * clamp01(growthSpan)
    return EASINGS[ease](t / span, overshoot)
  }

  /** Fondu d'un élément, raideur réglable (`fadeCurve`). */
  private fadeOut(t: number, from: number, to: number, power = 1): number {
    return fade(t, from, to, power * this.tuning.fadeCurve)
  }

  private drawShape(t: number): void {
    const { s, k, rot, c } = this
    const { glow, lineLength: line, ringSize: ring, rays } = this.tuning
    const sp = this.sprites
    switch (this.tier) {
      case 'spark': {
        // Basique : un halo bref et une onde fine.
        const flash = s * (1.6 + 1.4 * outExpo(t / 160))
        this.blit(sp.glow, c, c, flash, flash, 0, 0.9 * glow * this.fadeOut(t, 40, 280, 1.5))
        const wave = (at: number) => s * ring * (1 + 2.2 * this.grow(at, 380, 400))
        this.blitGrowing(sp.ring, wave, t, 0, 0.8 * this.fadeOut(t, 0, 400, 2))
        break
      }
      case 'slash': {
        // La croix se tranche en plusieurs coups, puis s'affine et s'éteint.
        const halo = s * (2.2 + 1.2 * outExpo(t / 140))
        this.blit(sp.glow, c, c, halo, halo, 0, 0.85 * glow * this.fadeOut(t, 60, 360, 1.5))
        const blades = Math.max(1, Math.min(6, rays))
        for (let i = 0; i < blades; i++) {
          const local = t - i * 45
          if (local <= 0) continue
          const length = s * line * (4 + 0.8 * k) * this.grow(local, 110, 480)
          const thin = 1 - 0.7 * outCubic((local - 120) / 380)
          const angle = rot + Math.PI / 4 + (i * Math.PI) / blades
          const alpha = this.fadeOut(local, 160, 480, 1.4)
          this.blit(sp.blade, c, c, length, (length / 4) * thin * 1.3, angle, alpha)
        }
        const pop = s * 3 * line * this.grow(t, 150, 420)
        this.blit(sp.star, c, c, pop, pop, rot + Math.PI / 4, this.fadeOut(t, 120, 420))
        break
      }
      case 'nova': {
        // Étoile dorée qui éclate dans un anneau, sur fond de rayons.
        const flash = s * 4.2 * outExpo(t / 110)
        this.blit(sp.hot, c, c, flash, flash, 0, glow * this.fadeOut(t, 30, 240, 1.6))
        const fan = s * line * (4 + 2.2 * this.grow(t, 300, 620))
        this.blit(sp.rays, c, c, fan, fan, rot + t * 0.0004, 0.75 * this.fadeOut(t, 120, 620))
        const circle = (at: number) => s * ring * (4.6 + 0.6 * k) * this.grow(at, 230, 720)
        this.blitGrowing(sp.ring, circle, t, 0, this.fadeOut(t, 380, 720, 1.2))
        // L'étoile se résorbe un peu en s'éteignant, sauf si elle grandit jusqu'au bout.
        const settle = 1 - 0.25 * (1 - clamp01(this.tuning.growthSpan)) * outCubic((t - 200) / 500)
        const star = s * line * (4.4 + 0.8 * k) * this.grow(t, 140, 600) * settle
        this.blit(sp.star, c, c, star, star, rot + t * 0.0006, this.fadeOut(t, 180, 600, 1.2))
        break
      }
      case 'surge': {
        // Déflagration : éclair, double onde de choc, nuage d'énergie qui tourbillonne.
        const flash = s * 5.4 * outExpo(t / 120)
        this.blit(sp.hot, c, c, flash, flash, 0, glow * this.fadeOut(t, 40, 300, 1.4))
        for (let i = 0; i < 2; i++) {
          const local = t - i * 90
          if (local <= 0) continue
          const reach = i === 0 ? 6 : 4.2
          const wave = (at: number) => s * ring * (1.5 + reach * this.grow(at, 440, 460))
          const alpha = (i === 0 ? 0.95 : 0.6) * this.fadeOut(local, 0, 460, 1.5)
          this.blitGrowing(sp.ring, wave, local, 0, alpha)
        }
        const fan = s * line * (5 + 2.5 * this.grow(t, 320, 720))
        this.blit(sp.rays, c, c, fan, fan, rot - t * 0.0005, 0.9 * this.fadeOut(t, 160, 720))
        const cloud = s * (2.4 + (3.4 + 0.6 * k) * this.grow(t, 300, 880))
        const cloudAlpha = this.fadeOut(t, 320, 880, 1.3)
        this.blit(sp.plasma[0], c, c, cloud, cloud, rot + t * 0.0009, cloudAlpha)
        const inner = cloud * 0.8
        this.blit(sp.plasma[1], c, c, inner, inner, -rot - t * 0.0013, 0.7 * cloudAlpha)
        break
      }
    }
  }
}
