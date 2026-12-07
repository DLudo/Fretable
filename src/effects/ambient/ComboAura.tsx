import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from 'motion/react'

import type { NeckLayout, Point } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { grainPass } from '../grain'
import { resolveCssColor } from '../kit'
import { COMBO_AURA, type ComboAuraConfig } from './combo-aura.config'

export interface ComboAuraProps {
  /** Combo en cours : l'aura s'allume, puis s'éteint en fondu quand il retombe. */
  active: boolean
  layout: NeckLayout
  projection: BoardProjection
  /**
   * Réglages (par défaut `COMBO_AURA`). En changer pendant le combo (passage au
   * combo enflammé) ravive l'aura : nouvel éclat et nouvelle gerbe.
   */
  config?: ComboAuraConfig
}

interface Segment {
  /** Extrémités en px dans le canvas (marge comprise) et en mm sur le manche. */
  a: Point
  b: Point
  aMm: Point
  bMm: Point
  length: number
  /** Normale sortante et tangente unitaires (px). */
  nx: number
  ny: number
  tx: number
  ty: number
}

interface AuraGeometry {
  width: number
  height: number
  /** Bord du manche : bout coupé, haut, sillet, bas, bout coupé. */
  path: Point[]
  /** Intérieur du manche (sillet compris), effacé du halo pour garder les cordes lisibles. */
  inside: Point[]
  segments: Segment[]
  totalLength: number
  endX: number
  fadeFrom: Point
  fadeTo: Point
}

/**
 * Particule. Sa position est relative au manche (px, sans la marge `bleedPx`) :
 * changer de réglages en plein combo ne la déplace pas.
 */
interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  radius: number
  spark: boolean
  /** Braise floue de premier plan (bokeh). */
  bokeh: boolean
  /** Phase et fréquence propres : turbulence et scintillement ne battent pas à l'unisson. */
  phase: number
  freq: number
  /** Poussée vers le haut (px/s²) : pleine sur le bord du haut, nulle sur celui du bas. */
  lift: number
}

/** Les particules s'effacent dans les derniers px avant le bord du canvas, au lieu d'y être tranchées. */
const EDGE_FADE_PX = 16

/** Contour du manche projeté à l'écran, avec normales sortantes et fondu de l'extrémité. */
function auraGeometry(
  layout: NeckLayout,
  projection: BoardProjection,
  config: ComboAuraConfig,
): AuraGeometry {
  const bleed = config.bleedPx
  const px = (p: Point): Point => {
    const q = projection.toPx(p)
    return { x: q.x + bleed, y: q.y + bleed }
  }
  const [topNut, topEnd, bottomEnd, bottomNut] = layout.outline
  const nutTop = { x: layout.nut.x0, y: -layout.nut.halfWidth }
  const nutBottom = { x: layout.nut.x0, y: layout.nut.halfWidth }
  const pathMm = [topEnd, topNut, nutTop, nutBottom, bottomNut, bottomEnd]
  const center = px({ x: layout.endX / 2, y: 0 })

  const segments: Segment[] = []
  for (let i = 0; i < pathMm.length - 1; i++) {
    const aMm = pathMm[i]
    const bMm = pathMm[i + 1]
    const a = px(aMm)
    const b = px(bMm)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length < 0.5) continue
    const tx = (b.x - a.x) / length
    const ty = (b.y - a.y) / length
    // Normale orientée vers l'extérieur du manche.
    const mid = { x: (a.x + b.x) / 2 - center.x, y: (a.y + b.y) / 2 - center.y }
    const outward = -ty * mid.x + tx * mid.y >= 0 ? 1 : -1
    segments.push({ a, b, aMm, bMm, length, nx: -ty * outward, ny: tx * outward, tx, ty })
  }

  return {
    width: projection.width + bleed * 2,
    height: projection.height + bleed * 2,
    path: pathMm.map(px),
    inside: [nutTop, topEnd, bottomEnd, nutBottom].map(px),
    segments,
    totalLength: segments.reduce((sum, s) => sum + s.length, 0),
    endX: layout.endX,
    fadeFrom: px({ x: layout.endX - config.glow.endFadeMm, y: 0 }),
    fadeTo: px({ x: layout.endX, y: 0 }),
  }
}

const rgba = ([r, g, b, a]: [number, number, number, number], alpha = 1) =>
  `rgba(${r}, ${g}, ${b}, ${a * alpha})`

const between = (random: () => number, [min, max]: [number, number]) => min + (max - min) * random()

function polygon(ctx: CanvasRenderingContext2D, points: Point[], close: boolean) {
  ctx.beginPath()
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
  if (close) ctx.closePath()
}

/** Halo pré-rendu une fois par taille : chaque frame ne fait que le recopier. */
function renderGlow(
  geometry: AuraGeometry,
  colors: { glow: string; rim: string },
  config: ComboAuraConfig,
  dpr: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(geometry.width * dpr)
  canvas.height = Math.ceil(geometry.height * dpr)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.scale(dpr, dpr)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  // Halo : couches floues superposées (le flou d'ombre ignore l'échelle, d'où le facteur dpr).
  ctx.strokeStyle = colors.glow
  ctx.shadowColor = colors.glow
  ctx.lineWidth = config.glow.rimWidthPx * 2
  for (let i = 0; i < config.glow.passes; i++) {
    ctx.shadowBlur = config.glow.blurPx * dpr * (0.6 + (0.8 * i) / Math.max(1, config.glow.passes))
    polygon(ctx, geometry.path, false)
    ctx.stroke()
  }

  // Le halo reste à l'extérieur : l'intérieur est effacé, les cordes restent nettes.
  ctx.shadowBlur = 0
  ctx.globalCompositeOperation = 'destination-out'
  polygon(ctx, geometry.inside, true)
  ctx.fill()

  // Liseré net sur le bord.
  ctx.globalCompositeOperation = 'source-over'
  ctx.strokeStyle = colors.rim
  ctx.shadowColor = colors.glow
  ctx.shadowBlur = config.glow.blurPx * 0.4 * dpr
  ctx.lineWidth = config.glow.rimWidthPx
  polygon(ctx, geometry.path, false)
  ctx.stroke()

  // Fondu vers le bout coupé du manche, comme la touche elle-même.
  ctx.shadowBlur = 0
  ctx.globalCompositeOperation = 'destination-out'
  const fade = ctx.createLinearGradient(
    geometry.fadeFrom.x,
    geometry.fadeFrom.y,
    geometry.fadeTo.x,
    geometry.fadeTo.y,
  )
  fade.addColorStop(0, 'rgba(0, 0, 0, 0)')
  fade.addColorStop(1, 'rgba(0, 0, 0, 1)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, geometry.width, geometry.height)
  return canvas
}

/** Paliers de refroidissement des braises (0 : étincelle, 1 : teinte refroidie). */
const HEAT_STEPS = [0, 0.25, 0.5, 0.7, 0.85, 1]

type Rgba = [number, number, number, number]
const mix = (a: Rgba, b: Rgba, t: number): Rgba => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
  a[3] + (b[3] - a[3]) * t,
]

/** Disque flou à bord doux et cœur plat, comme une braise hors de la profondeur de champ. */
function renderBokeh(color: Rgba): HTMLCanvasElement {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, rgba(color, 0.75))
  gradient.addColorStop(0.55, rgba(color, 0.6))
  gradient.addColorStop(0.8, rgba(color, 0.3))
  gradient.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  return canvas
}

/** Point lumineux généré (cœur plein, bord évanescent), quand aucune texture n'est fournie. */
function renderDot(color: [number, number, number, number]): HTMLCanvasElement {
  const size = 32
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
  gradient.addColorStop(0, rgba(color))
  gradient.addColorStop(0.3, rgba(color, 0.85))
  gradient.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  return canvas
}

/**
 * Aura de combo : halo bleu et particules qui s'échappent du pourtour du manche
 * (orangé et flammes montantes avec `COMBO_FIRE_AURA`).
 *
 * Rendu procédural sur un canvas posé sur le calque du manche, débordant de
 * `bleedPx`. Le halo est pré-rendu à chaque changement de taille ; seules les
 * particules sont recalculées à chaque frame, et la boucle s'arrête dès que
 * l'aura est éteinte. En mouvement réduit : halo fixe, sans particules.
 */
export function ComboAura({
  active,
  layout,
  projection,
  config = COMBO_AURA,
}: ComboAuraProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Reste monté le temps du fondu de sortie et des dernières particules.
  const [visible, setVisible] = useState(active)
  if (active && !visible) setVisible(true)

  const geometry = useMemo(
    () => auraGeometry(layout, projection, config),
    [layout, projection, config],
  )

  // État de l'animation, conservé d'une frame et d'un redimensionnement à l'autre.
  const engine = useRef({
    level: 0,
    introAt: Number.NEGATIVE_INFINITY,
    pendingBurst: 0,
    emitDebt: 0,
    particles: [] as Particle[],
  })
  const activeRef = useRef(false)
  // Réglages avec lesquels l'aura s'est allumée (`null` éteinte) : en changer la ravive.
  const ignitedWith = useRef<ComboAuraConfig | null>(null)
  useEffect(() => {
    if (active && ignitedWith.current !== config) {
      engine.current.introAt = performance.now()
      engine.current.pendingBurst = config.particles.burst
    }
    ignitedWith.current = active ? config : null
    activeRef.current = active
  }, [active, config])

  useEffect(() => {
    const canvas = canvasRef.current
    const host = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    if (!canvas || !host || !ctx) return

    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.ceil(geometry.width * dpr)
    canvas.height = Math.ceil(geometry.height * dpr)
    const color = (css: string) => resolveCssColor(host, css).rgba
    const glow = renderGlow(
      geometry,
      { glow: rgba(color(config.colors.glow)), rim: rgba(color(config.colors.rim)) },
      config,
      dpr,
    )
    const particleRgba = color(config.colors.particle)
    const sparkRgba = color(config.colors.spark)
    const coolRgba = color(config.colors.cool)
    const dots = {
      particle: renderDot(particleRgba),
      spark: renderDot(sparkRgba),
    }
    // Refroidissement : étincelle → couleur → teinte refroidie, en paliers pré-rendus.
    const heat = HEAT_STEPS.map((u) =>
      renderDot(
        u < 0.5 ? mix(sparkRgba, particleRgba, u * 2) : mix(particleRgba, coolRgba, u * 2 - 1),
      ),
    )
    const bokehDisc = renderBokeh(particleRgba)
    let texture: HTMLImageElement | null = null
    if (config.particles.sprite) {
      const image = new Image()
      image.onload = () => (texture = image)
      image.src = config.particles.sprite
    }

    const random = Math.random
    const bleed = config.bleedPx
    const state = engine.current
    const { particles } = state

    const spawn = () => {
      let along = random() * geometry.totalLength
      const segment =
        geometry.segments.find((s) => (along -= s.length) <= 0) ??
        geometry.segments[geometry.segments.length - 1]
      if (!segment) return
      const u = random()
      // Moins de particules vers le bout coupé du manche.
      const xMm = segment.aMm.x + (segment.bMm.x - segment.aMm.x) * u
      if (random() > Math.min(1, (geometry.endX - xMm) / config.glow.endFadeMm)) return
      const bokeh = random() < config.particles.bokehRatio
      // Les braises floues, « plus proches », dérivent plus lentement et vivent plus longtemps.
      const speed = between(random, config.particles.speedPxPerSecond) * (bokeh ? 0.45 : 1)
      const slide = (random() * 2 - 1) * config.particles.drift
      particles.push({
        x: segment.a.x + (segment.b.x - segment.a.x) * u + segment.nx * random() * 2 - bleed,
        y: segment.a.y + (segment.b.y - segment.a.y) * u + segment.ny * random() * 2 - bleed,
        vx: (segment.nx + segment.tx * slide) * speed,
        vy: (segment.ny + segment.ty * slide) * speed,
        age: 0,
        life: (between(random, config.particles.lifeMs) / 1000) * (bokeh ? 1.4 : 1),
        radius:
          between(random, config.particles.radiusPx) * (bokeh ? config.particles.bokehSize : 1),
        spark: !bokeh && random() < config.particles.sparkRatio,
        bokeh,
        phase: random() * Math.PI * 2,
        freq: 0.6 + random() * 0.8,
        // Les braises du bord du bas ne remontent pas : elles traverseraient les cordes.
        lift: (config.particles.lift * (1 - segment.ny)) / 2,
      })
    }

    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const on = activeRef.current

      // Apparition et extinction.
      const step = (dt * 1000) / (on ? config.glow.fadeInMs : config.glow.fadeOutMs)
      state.level = on ? Math.min(1, state.level + step) : Math.max(0, state.level - step)

      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      // Halo : respiration et éclat de déclenchement.
      const breath = reduceMotion
        ? 1
        : 1 -
          config.glow.pulseDepth *
            (0.5 - 0.5 * Math.cos((now / 1000) * Math.PI * 2 * config.glow.pulseHz))
      const boost = reduceMotion
        ? 0
        : config.glow.introBoost * Math.exp(-(now - state.introAt) / config.glow.introDecayMs)
      ctx.globalAlpha = state.level * breath
      ctx.drawImage(glow, 0, 0)
      if (boost > 0.01) {
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = Math.min(1, state.level * boost)
        ctx.drawImage(glow, 0, 0)
      }

      // Particules.
      if (!reduceMotion) {
        if (on) {
          state.emitDebt += config.particles.ratePerSecond * dt * state.level
          let count = Math.floor(state.emitDebt) + state.pendingBurst
          state.emitDebt -= Math.floor(state.emitDebt)
          state.pendingBurst = 0
          while (count-- > 0 && particles.length < config.particles.max) spawn()
        }
        const drag = Math.max(0, 1 - config.particles.drag * dt)
        const { turbulence, flicker, cooling, streak } = config.particles
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.globalCompositeOperation = 'lighter'
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i]
          p.age += dt
          if (p.age >= p.life) {
            particles.splice(i, 1)
            continue
          }
          p.vx *= drag
          p.vy *= drag
          p.vy -= p.lift * dt
          // Turbulence : un souffle qui ondule, propre à chaque braise.
          if (turbulence > 0) {
            const clock = now / 1000
            p.vx += Math.sin(clock * 3.1 * p.freq + p.phase) * turbulence * dt
            p.vy += Math.cos(clock * 2.3 * p.freq + p.phase * 1.7) * turbulence * 0.5 * dt
          }
          p.x += p.vx * dt
          p.y += p.vy * dt
          const x = p.x + bleed
          const y = p.y + bleed
          const edge = Math.min(x, y, geometry.width - x, geometry.height - y) / EDGE_FADE_PX
          if (edge <= 0) continue
          const t = p.age / p.life
          // Scintillement rapide (≈ 6 à 14 Hz), plus marqué pour les étincelles.
          const flick =
            flicker > 0 ? 1 - flicker * 0.5 * (1 + Math.sin(now * 0.06 * p.freq + p.phase * 3)) : 1
          ctx.globalAlpha =
            Math.pow(1 - t, 1.4) *
            Math.max(0.35, state.level) *
            Math.min(1, edge) *
            (p.bokeh ? config.particles.bokehOpacity : flick)
          const swell = 1 + 0.6 * Math.sin(Math.PI * Math.min(1, t * 2))
          if (p.bokeh) {
            const size = p.radius * swell * 2.4
            ctx.drawImage(bokehDisc, x - size / 2, y - size / 2, size, size)
            continue
          }
          const step =
            cooling > 0
              ? Math.min(
                  HEAT_STEPS.length - 1,
                  Math.floor((p.spark ? t : 0.35 + t * 0.65) * cooling * HEAT_STEPS.length),
                )
              : -1
          const image = texture ?? (step >= 0 ? heat[step] : p.spark ? dots.spark : dots.particle)
          const size = p.radius * swell * 2.4
          const speed = Math.hypot(p.vx, p.vy)
          if (streak > 0 && speed > 1) {
            // Étincelle étirée dans le sens de sa course : un trait qui file.
            const length = size + speed * streak * 0.06
            const width = size * 0.55
            const cos = p.vx / speed
            const sin = p.vy / speed
            ctx.setTransform(dpr * cos, dpr * sin, -dpr * sin, dpr * cos, dpr * x, dpr * y)
            ctx.drawImage(image, -length / 2, -width / 2, length, width)
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          } else {
            ctx.drawImage(image, x - size / 2, y - size / 2, size, size)
          }
        }
        // L'intérieur du manche reste net : une braise qui y repasse s'y efface.
        ctx.globalCompositeOperation = 'destination-out'
        ctx.globalAlpha = 1
        polygon(ctx, geometry.inside, true)
        ctx.fill()
      } else {
        particles.length = 0
      }

      grainPass(ctx, now, dpr)

      if (!on && state.level <= 0 && particles.length === 0) {
        setVisible(false)
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [visible, geometry, reduceMotion, config])

  if (!visible) return null
  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-slot="combo-aura"
      className="pointer-events-none absolute"
      style={{
        left: -config.bleedPx,
        top: -config.bleedPx,
        width: geometry.width,
        height: geometry.height,
      }}
    />
  )
}
