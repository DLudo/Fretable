import { motion, type Transition } from 'motion/react'

import { duration, ease } from '@/theme/motion'

/** Respiration de la gélule, au rythme du halo des points. */
const PULSE: Transition = { duration: duration.pulse, ease: ease.inOut, repeat: Infinity }

interface Point {
  x: number
  y: number
}

interface PairLinkProps {
  from: Point
  to: Point
  /** Rayon du point à deviner (mm) : la gélule l'enveloppe, le lien le traverse. */
  r: number
  reduceMotion: boolean
}

/**
 * Aura Crusher : lien d'une note double. Une gélule violette, translucide,
 * enveloppe les deux points ; un trait plus clair les relie en son cœur. Les
 * deux notes se lisent d'un coup d'œil comme un seul geste, à jouer ensemble.
 * Posée sous les points, à monter dans `AnimatePresence`.
 */
export function PairLink({ from, to, r, reduceMotion }: PairLinkProps) {
  return (
    <motion.g
      data-slot="fretboard-pair-link"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: duration.fast, ease: ease.outQuart } }}
      exit={{ opacity: 0, transition: { duration: duration.instant } }}
    >
      <motion.line
        data-slot="fretboard-pair-capsule"
        x1={from.x}
        y1={from.y}
        x2={to.x}
        y2={to.y}
        strokeLinecap="round"
        strokeWidth={r * 3.1}
        style={{ stroke: 'var(--boss-violet)' }}
        initial={{ strokeOpacity: 0.3 }}
        animate={reduceMotion ? undefined : { strokeOpacity: [0.22, 0.38, 0.22] }}
        transition={PULSE}
      />
      <line
        data-slot="fretboard-pair-bond"
        x1={from.x}
        y1={from.y}
        x2={to.x}
        y2={to.y}
        strokeLinecap="round"
        strokeWidth={r * 0.32}
        style={{ stroke: 'var(--boss-violet-soft)' }}
      />
    </motion.g>
  )
}

interface PairTouchProps {
  cx: number
  cy: number
  r: number
  /** Fenêtre pour jouer l'autre note (ms) : l'onde s'éteint avec elle. */
  windowMs: number
  reduceMotion: boolean
}

/**
 * Aura Crusher : moitié d'une note double déjà jouée. Une onde violette part
 * du point et s'éteint à la fin de la fenêtre où l'autre note doit suivre.
 * Clé = instant de la touche : une nouvelle touche relance l'onde.
 */
export function PairTouch({ cx, cy, r, windowMs, reduceMotion }: PairTouchProps) {
  return (
    <motion.circle
      data-slot="fretboard-pair-touch"
      cx={cx}
      cy={cy}
      r={r * 1.35}
      fill="none"
      strokeWidth={r * 0.32}
      style={{
        stroke: 'var(--boss-violet-vivid)',
        transformBox: 'fill-box',
        transformOrigin: 'center',
      }}
      initial={{ opacity: 1, scale: 1 }}
      animate={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.9 }}
      transition={{ duration: windowMs / 1000, ease: ease.outQuart }}
    />
  )
}
