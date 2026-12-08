import { useCallback, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'

import { ease } from '@/theme/motion'

/**
 * Gerbe de feu d'un bloc gagné : une onde de choc, un éclat au cœur, des
 * étincelles jaunes projetées hors du bloc sur une courbe d'explosion (départ
 * brutal, freinage long), et quelques braises qui montent en s'éteignant.
 */
const BURST = {
  sparks: 26,
  embers: 14,
  /** Distance parcourue au-delà du bord du bloc (px), étincelles puis braises. */
  sparkReach: [40, 110],
  emberReach: [18, 60],
  /** Durée d'une étincelle, d'une braise (s). */
  sparkS: [0.36, 0.56],
  emberS: [0.55, 0.8],
  /** Montée des braises (px), comme portées par la chaleur. */
  emberRise: [10, 34],
} as const

const between = ([min, max]: readonly [number, number]) => min + Math.random() * (max - min)

/** Distance du centre au bord d'un bloc de demi-côtés `rx`, `ry`, dans la direction `angle`. */
const edge = (angle: number, rx: number, ry: number) =>
  1 / Math.hypot(Math.cos(angle) / rx, Math.sin(angle) / ry)

interface Particle {
  angle: number
  from: { x: number; y: number }
  to: { x: number; y: number }
  duration: number
  delay: number
  size: number
}

function scatter(rect: DOMRect): { sparks: Particle[]; embers: Particle[] } {
  const rx = rect.width / 2
  const ry = rect.height / 2
  const launch = (count: number, reach: readonly [number, number]) =>
    Array.from({ length: count }, (_, i): Particle => {
      // Réparties tout autour, un peu désordonnées.
      const angle = ((i + Math.random() * 0.8) / count) * Math.PI * 2
      const border = edge(angle, rx, ry)
      const start = border * (0.35 + Math.random() * 0.35)
      const end = border + between(reach)
      return {
        angle,
        from: { x: Math.cos(angle) * start, y: Math.sin(angle) * start },
        to: { x: Math.cos(angle) * end, y: Math.sin(angle) * end },
        duration: 0,
        delay: Math.random() * 0.06,
        size: 0,
      }
    })
  return {
    sparks: launch(BURST.sparks, BURST.sparkReach).map((p) => ({
      ...p,
      duration: between(BURST.sparkS),
      size: 10 + Math.random() * 14,
    })),
    embers: launch(BURST.embers, BURST.emberReach).map((p) => ({
      ...p,
      to: { x: p.to.x, y: p.to.y - between(BURST.emberRise) },
      duration: between(BURST.emberS),
      delay: 0.05 + Math.random() * 0.12,
      size: 2 + Math.random() * 2.5,
    })),
  }
}

/**
 * Gerbe de feu jaune sur un bloc qui vient d'être gagné. Posée dans le bloc
 * (positionné), elle s'y mesure puis se dessine par-dessus toute la page, sans
 * être rognée par une grille qui défile.
 */
export function CardBurst(): ReactNode {
  const [rect, setRect] = useState<DOMRect | null>(null)
  const measure = useCallback((node: HTMLSpanElement | null) => {
    if (node) setRect(node.getBoundingClientRect())
  }, [])
  return (
    <>
      <span ref={measure} aria-hidden className="pointer-events-none absolute inset-0" />
      {rect && createPortal(<Burst rect={rect} />, document.body)}
    </>
  )
}

function Burst({ rect }: { rect: DOMRect }): ReactNode {
  const [{ sparks, embers }] = useState(() => scatter(rect))
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const core = Math.max(rect.width, rect.height) * 0.75
  return (
    <div aria-hidden data-slot="card-burst" className="pointer-events-none fixed inset-0 z-50">
      {/* Onde de choc : le contour du bloc, projeté et dissous. */}
      <motion.span
        className="absolute rounded-2xl border-2 border-rating-star shadow-[0_0_24px_var(--rating-star)]"
        style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
        initial={{ opacity: 0.9, scale: 1 }}
        animate={{ opacity: 0, scale: 1.4 }}
        transition={{ duration: 0.5, ease: ease.outExpo }}
      />
      {/* Éclat du cœur : une boule de lumière qui gonfle et s'éteint. */}
      <motion.span
        className="absolute rounded-full mix-blend-screen"
        style={{
          left: cx - core / 2,
          top: cy - core / 2,
          width: core,
          height: core,
          background:
            'radial-gradient(circle, color-mix(in oklab, var(--rating-star) 45%, white) 0%, var(--rating-star) 28%, color-mix(in oklab, var(--combo-fire) 60%, transparent) 50%, transparent 70%)',
        }}
        initial={{ opacity: 0.95, scale: 0.35 }}
        animate={{ opacity: 0, scale: 1.25 }}
        transition={{ duration: 0.42, ease: ease.outExpo }}
      />
      {sparks.map((spark, i) => (
        <motion.span
          key={`s${i}`}
          className="absolute size-0"
          style={{ left: cx, top: cy }}
          initial={{ x: spark.from.x, y: spark.from.y, opacity: 1, scale: 1 }}
          animate={{ x: spark.to.x, y: spark.to.y, opacity: [1, 1, 0], scale: 0.3 }}
          transition={{
            duration: spark.duration,
            delay: spark.delay,
            ease: ease.outExpo,
            // Elle brille le temps du jet, puis s'éteint en se ramassant sur sa tête.
            opacity: { duration: spark.duration, delay: spark.delay, times: [0, 0.35, 1] },
            scale: { duration: spark.duration, delay: spark.delay, ease: ease.inQuad },
          }}
        >
          {/* La tête, blanche et chaude, en avant ; la traîne, jaune puis orangée, derrière. */}
          <span
            className="absolute right-0 h-[3px] rounded-full"
            style={{
              top: -1.5,
              width: spark.size,
              transform: `rotate(${spark.angle}rad)`,
              transformOrigin: 'right center',
              background:
                'linear-gradient(90deg, transparent, var(--combo-fire) 35%, var(--rating-star) 70%, color-mix(in oklab, var(--rating-star) 30%, white))',
              boxShadow: '0 0 6px var(--rating-star)',
            }}
          />
        </motion.span>
      ))}
      {embers.map((ember, i) => (
        <motion.span
          key={`e${i}`}
          className="absolute rounded-full bg-rating-star"
          style={{
            left: cx - ember.size / 2,
            top: cy - ember.size / 2,
            width: ember.size,
            height: ember.size,
            boxShadow: '0 0 8px var(--combo-fire)',
          }}
          initial={{ x: ember.from.x, y: ember.from.y, opacity: 1, scale: 1 }}
          animate={{ x: ember.to.x, y: ember.to.y, opacity: 0, scale: 0.4 }}
          transition={{ duration: ember.duration, delay: ember.delay, ease: ease.outQuart }}
        />
      ))}
    </div>
  )
}
