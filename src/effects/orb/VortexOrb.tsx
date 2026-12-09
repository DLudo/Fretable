import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from 'motion/react'

import { getGrain } from '../grain'
import type { OrbBackdrop } from './backdrop'
import { resolveCssColor } from '../kit'
import { ORB_QUALITY_TIERS, VORTEX_ORB, type OrbQuality, type VortexOrbConfig } from './orb.config'
import { ORB_CANVAS_SPAN, OrbRenderer, type OrbColors, type OrbGrain } from './renderer'

/** Relevé de coût, pour le lab. */
export interface OrbStats {
  /** Images par seconde effectivement dessinées. */
  fps: number
  /** Temps de script moyen par image (ms) : écriture des uniformes et envoi des dessins. */
  scriptMs: number
  /** Pixels du canvas, ceux que le GPU colore à chaque image. */
  pixels: number
  /** Particules dessinées. */
  particles: number
}

export interface VortexOrbProps {
  /** Note en attente : l'orbe se déploie ; `false`, elle implose puis s'éteint. */
  active: boolean
  /** Centre de la note (px, dans le parent positionné). */
  x: number
  y: number
  /** Rayon de la note (px). */
  noteRadius: number
  config?: VortexOrbConfig
  quality?: OrbQuality
  /**
   * Fond sous l'orbe (instantané du manche, voir `snapshotSvg`), que le
   * tourbillon déforme. Sans lui, l'orbe se pose sur le manche sans le tordre.
   */
  backdrop?: OrbBackdrop | null
  /** Mouvement réduit (par défaut, la préférence du système) : une orbe figée, sans particules. */
  reducedMotion?: boolean
  /** Relevé de coût, deux fois par seconde tant que l'orbe tourne. */
  onStats?: (stats: OrbStats) => void
  /** WebGL indisponible : l'orbe ne s'affiche pas. */
  onUnsupported?: (unsupported: boolean) => void
}

/** Rayon du repère au format bureau (px) : l'échelle de référence des tailles de particules. */
const DESKTOP_NOTE_RADIUS = 10.5
/** L'horloge des shaders se replie toutes les heures. */
const TIME_WRAP_S = 3600
/** Image figée du mouvement réduit : un instant où les bras sont bien dessinés. */
const STILL_TIME_S = 12.4
const STATS_EVERY_MS = 500

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))

function resolveColors(host: Element, colors: VortexOrbConfig['colors']): OrbColors {
  const rgb = (css: string): [number, number, number] => {
    const [r, g, b] = resolveCssColor(host, css).rgba
    return [r / 255, g / 255, b / 255]
  }
  return {
    deep: rgb(colors.deep),
    mid: rgb(colors.mid),
    light: rgb(colors.light),
    veil: rgb(colors.veil),
  }
}

/** Grain des effets en vigueur, à l'échelle du canvas. */
function currentGrain(now: number, dpr: number): OrbGrain {
  const grain = getGrain()
  if (grain.scope !== 'effects' || grain.intensity <= 0) {
    return { intensity: 0, cell: 1, threshold: 1, feather: 0, offset: [0, 0] }
  }
  const step = grain.fps > 0 ? Math.floor(now / (1000 / grain.fps)) : 0
  return {
    intensity: grain.intensity,
    cell: Math.max(1, grain.size * dpr),
    threshold: grain.whiteThreshold,
    feather: grain.feather,
    offset: [(step * 73) % 128, (step * 151) % 128],
  }
}

/**
 * Orbe tourbillonnante autour d'une note : un vortex violet aux bras tordus,
 * un voile sombre, un liseré qui enserre la note, un cercle de sort et des
 * particules aspirées ou en orbite.
 *
 * Un petit canvas WebGL centré sur la note : le shader est compilé une fois
 * (au montage, ou au changement de qualité), puis chaque image n'écrit que des
 * uniformes, sans allocation. La boucle s'arrête dès l'implosion achevée. Sans
 * WebGL, rien ne s'affiche et `onUnsupported` le signale.
 */
export function VortexOrb({
  active,
  x,
  y,
  noteRadius,
  config = VORTEX_ORB,
  quality = 'high',
  backdrop = null,
  reducedMotion,
  onStats,
  onUnsupported,
}: VortexOrbProps): ReactNode {
  const systemReduced = useReducedMotion() ?? false
  const reduce = reducedMotion ?? systemReduced
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [renderer, setRenderer] = useState<OrbRenderer | null>(null)
  // Contexte perdu puis rendu : on recrée le rendu.
  const [generation, setGeneration] = useState(0)
  const tier = ORB_QUALITY_TIERS[quality]

  const radius = noteRadius * config.vortex.size
  const side = Math.ceil(radius * ORB_CANVAS_SPAN)

  // Dernières props, lues par la boucle sans la relancer à chaque réglage.
  const live = useRef({ config, noteRadius, onStats, onUnsupported })
  useLayoutEffect(() => {
    live.current = { config, noteRadius, onStats, onUnsupported }
  })

  // Chronologie : apparition et implosion.
  const timeline = useRef({ appearAt: Number.NEGATIVE_INFINITY, vanishAt: null as number | null })
  const [running, setRunning] = useState(active)
  if (active && !running) setRunning(true)
  useEffect(() => {
    const now = performance.now()
    if (active) {
      timeline.current = { appearAt: now, vanishAt: null }
    } else if (timeline.current.vanishAt === null) {
      timeline.current.vanishAt = now
    }
  }, [active])

  // Rendu WebGL, un par canvas (le canvas change avec la qualité).
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const created = OrbRenderer.create(canvas, tier)
    live.current.onUnsupported?.(created === null)
    setRenderer(created)
    const lost = (event: Event) => {
      event.preventDefault()
      setRenderer(null)
    }
    const restored = () => setGeneration((n) => n + 1)
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', restored)
    return () => {
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      created?.dispose()
      setRenderer(null)
    }
  }, [tier, generation])

  // Couleurs, résolues dans le contexte du canvas (jetons du thème compris).
  useEffect(() => {
    const canvas = canvasRef.current
    if (renderer && canvas) renderer.setColors(resolveColors(canvas, config.colors))
  }, [renderer, config.colors])

  const dpr = Math.min(tier.dpr, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)

  // Fond à déformer : la part de l'instantané sous le canvas, envoyée une fois au GPU.
  const crop = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (!renderer) return
    if (!backdrop) {
      renderer.setBackdrop(null)
      return
    }
    crop.current ??= document.createElement('canvas')
    const canvas = crop.current
    const px = Math.ceil(side * dpr)
    canvas.width = px
    canvas.height = px
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const { image, scale } = backdrop
    const left = (x - side / 2) * scale
    const top = (y - side / 2) * scale
    ctx.clearRect(0, 0, px, px)
    ctx.drawImage(image, left, top, side * scale, side * scale, 0, 0, px, px)
    renderer.setBackdrop(canvas)
  }, [renderer, backdrop, x, y, side, dpr])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !renderer || !running) return
    // Redimensionner efface le canvas : seulement si la taille change vraiment.
    const px = Math.ceil(side * dpr)
    if (canvas.width !== px) canvas.width = px
    if (canvas.height !== px) canvas.height = px

    const frameAt = (now: number, animated: boolean) => {
      const { config: c } = live.current
      const { appearAt, vanishAt } = timeline.current
      const appear = c.motion.appearMs > 0 ? clamp01((now - appearAt) / c.motion.appearMs) : 1
      const vanish =
        vanishAt === null
          ? 0
          : c.motion.vanishMs > 0
            ? clamp01((now - vanishAt) / c.motion.vanishMs)
            : 1
      const breath =
        1 -
        c.vortex.pulseDepth * (0.5 - 0.5 * Math.cos((now / 1000) * Math.PI * 2 * c.vortex.pulseHz))
      return {
        time: animated ? (now / 1000) % TIME_WRAP_S : STILL_TIME_S,
        appear: animated ? easeOutCubic(appear) : 1,
        vanish: animated ? vanish : vanishAt === null ? 0 : 1,
        breath: animated ? breath : 1,
        particles: animated ? Math.round(c.particles.count * tier.particleShare) : 0,
      }
    }
    const geometryFor = () => {
      const { config: c, noteRadius: r } = live.current
      const orbRadius = r * c.vortex.size * dpr
      return {
        radius: orbRadius,
        note: 1 / c.vortex.size,
        pointPx: c.particles.size * (r / DESKTOP_NOTE_RADIUS) * dpr,
      }
    }

    // Mouvement réduit : une image figée, redessinée quand les réglages changent.
    if (reduce) {
      const frame = frameAt(performance.now(), false)
      if (frame.vanish >= 1) {
        renderer.clear()
        setRunning(false)
      } else {
        renderer.draw(live.current.config, frame, geometryFor(), currentGrain(0, dpr))
      }
      return
    }

    let raf = 0
    let frames = 0
    let script = 0
    let since = performance.now()
    const tick = () => {
      // L'horloge de la chronologie, pas l'horodatage de l'image : les deux
      // peuvent différer (horloge simulée des tests, images en retard).
      const now = performance.now()
      const start = now
      const frame = frameAt(now, true)
      if (frame.vanish >= 1) {
        renderer.clear()
        setRunning(false)
        return
      }
      renderer.draw(live.current.config, frame, geometryFor(), currentGrain(now, dpr))
      script += performance.now() - start
      frames++
      const report = live.current.onStats
      if (report && now - since >= STATS_EVERY_MS) {
        report({
          fps: (frames * 1000) / (now - since),
          scriptMs: script / frames,
          pixels: canvas.width * canvas.height,
          particles: frame.particles,
        })
        frames = 0
        script = 0
        since = now
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [renderer, running, reduce, side, dpr, tier, config, active])

  return (
    <canvas
      key={`${quality}-${generation}`}
      ref={canvasRef}
      aria-hidden
      data-slot="vortex-orb"
      data-active={active || undefined}
      className="pointer-events-none absolute"
      style={{
        left: x - side / 2,
        top: y - side / 2,
        width: side,
        height: side,
        visibility: running ? 'visible' : 'hidden',
      }}
    />
  )
}
