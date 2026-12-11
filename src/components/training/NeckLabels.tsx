import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

import { labelFontSize, REVEAL_CENTERED, REVEAL_PILL } from '@/effects/kit'
import type { FretPosition } from '@/game/engine/types'
import type { NeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { cn } from '@/lib/utils'
import { ease } from '@/theme/motion'

/**
 * Étiquettes et liens posés sur le manche, pour les explications du Learning
 * basics (les notes nommées d'un principe) et pour ses parties (la note
 * d'appui, en filigrane). Calque HTML au-dessus du manche (voir
 * `Fretboard.overlay`), sans capter les clics.
 */

/**
 * Aspect d'une étiquette : `main`, la pastille du repère (blanche) ; `soft`,
 * cerclée et discrète ; `accent`, ambrée (l'exception d'un principe) ; `hit`,
 * au vert acide des notes jouées juste.
 */
export type NeckLabelTone = 'main' | 'soft' | 'accent' | 'hit'

export interface NeckLabel {
  key: string
  stringIndex: number
  fret: number
  text: string
  tone?: NeckLabelTone
  /** Délai d'apparition (s), pour égrener les notes. */
  delay?: number
}

export interface NeckLink {
  key: string
  from: FretPosition
  to: FretPosition
  tone?: 'main' | 'accent'
  delay?: number
}

const TONE_STYLE: Record<NeckLabelTone, CSSProperties> = {
  main: {
    background: 'var(--marker)',
    color: 'var(--background)',
    boxShadow: '0 0 12px color-mix(in oklch, var(--marker) 40%, transparent)',
  },
  soft: {
    background: 'color-mix(in oklab, var(--background) 82%, transparent)',
    color: 'color-mix(in oklab, var(--foreground) 82%, transparent)',
    boxShadow: 'inset 0 0 0 1px color-mix(in oklab, var(--foreground) 38%, transparent)',
  },
  accent: {
    background: 'var(--assist)',
    color: 'var(--assist-foreground)',
    boxShadow: '0 0 14px color-mix(in oklch, var(--assist) 55%, transparent)',
  },
  hit: {
    background: 'color-mix(in oklab, var(--triad) 85%, transparent)',
    color: 'var(--triad-foreground)',
    boxShadow: '0 0 12px color-mix(in oklch, var(--triad) 45%, transparent)',
  },
}

const LINK_COLOR = {
  main: 'color-mix(in oklab, var(--marker) 55%, transparent)',
  accent: 'var(--assist)',
} as const

export interface NeckLabelsLayerProps {
  layout: NeckLayout
  projection: BoardProjection
  labels?: readonly NeckLabel[]
  links?: readonly NeckLink[]
  /** Taille des étiquettes, en part de celle d'un impact de frappe (manche chargé : plus petites). */
  scale?: number
}

const NONE: readonly never[] = []

export function NeckLabelsLayer({
  layout,
  projection,
  labels = NONE,
  links = NONE,
  scale = 1,
}: NeckLabelsLayerProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  const fontSize = labelFontSize(layout.markerRadius * 2 * projection.pxPerMm) * scale
  const placed = useMemo(
    () =>
      labels.map((label) => ({
        ...label,
        point: projection.toPx(layout.position(label.stringIndex, label.fret)),
      })),
    [labels, layout, projection],
  )
  const lines = useMemo(
    () =>
      links.map((link) => ({
        ...link,
        a: projection.toPx(layout.position(link.from.stringIndex, link.from.fret)),
        b: projection.toPx(layout.position(link.to.stringIndex, link.to.fret)),
      })),
    [links, layout, projection],
  )
  if (projection.width === 0) return null
  return (
    <div data-slot="neck-labels" aria-hidden className="pointer-events-none absolute inset-0">
      <svg
        className="absolute inset-0 overflow-visible"
        width={projection.width}
        height={projection.height}
      >
        <AnimatePresence>
          {lines.map(({ key, a, b, tone = 'main', delay = 0 }) => (
            <motion.line
              key={key}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={LINK_COLOR[tone]}
              strokeWidth={Math.max(1.5, fontSize * 0.14)}
              strokeLinecap="round"
              strokeDasharray={`${fontSize * 0.35} ${fontSize * 0.3}`}
              initial={{ opacity: 0, pathLength: reduceMotion ? 1 : 0 }}
              animate={{ opacity: 1, pathLength: 1 }}
              exit={{ opacity: 0 }}
              transition={{ delay, duration: reduceMotion ? 0.15 : 0.5, ease: ease.outQuart }}
            />
          ))}
        </AnimatePresence>
      </svg>
      <AnimatePresence>
        {placed.map(({ key, point, text, tone = 'main', delay = 0 }) => (
          <motion.span
            key={key}
            data-slot="neck-label"
            data-tone={tone}
            className="absolute size-0 overflow-visible"
            style={{ left: point.x, top: point.y }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ delay, duration: reduceMotion ? 0.15 : 0.3 }}
          >
            <span className={cn(REVEAL_CENTERED, 'z-10 w-max')} style={{ fontSize }}>
              <motion.span
                className={REVEAL_PILL}
                style={TONE_STYLE[tone]}
                initial={reduceMotion ? false : { scale: 0.5 }}
                animate={{ scale: 1 }}
                transition={{ delay, duration: 0.3, ease: ease.outBack }}
              >
                {text}
              </motion.span>
            </span>
          </motion.span>
        ))}
      </AnimatePresence>
    </div>
  )
}
