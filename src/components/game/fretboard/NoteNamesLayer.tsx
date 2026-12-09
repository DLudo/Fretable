import { useMemo, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

import { labelFontSize, REVEAL_CENTERED, REVEAL_PILL, revealPillStyle } from '@/effects/kit'
import { NOTATION } from '@/game/config'
import type { NeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import type { FretPosition } from '@/game/engine/types'
import { noteName } from '@/game/music/notes'
import { pitchClassAt } from '@/game/music/tuning'
import { cn } from '@/lib/utils'
import { duration, ease } from '@/theme/motion'

export interface NoteNamesLayerProps {
  /** `false` : le nom s'efface. */
  visible: boolean
  layout: NeckLayout
  projection: BoardProjection
  /** Case de la note à deviner ; `null` : rien à nommer. */
  target: FretPosition | null
  /** Opacité visée du nom (initiation : il s'estompe à mesure des réussites). */
  opacity?: number
  /**
   * Couleurs de la pastille et de son texte (expressions CSS), celles du
   * repère par défaut ; Hope Smasher y met le violet des boss.
   */
  color?: string
  ink?: string
}

/**
 * Nom de la note à deviner, inscrit sur sa case : l'étiquette du cœur d'un
 * impact de frappe (même pastille, même taille), à la couleur du repère. Il
 * surgit à chaque nouvelle note. Sert l'initiation (nom qui s'estompe case par
 * case), la case fragile d'Hope Smasher (en violet) et les cordes neuves.
 * Calque HTML posé sur le manche (voir `Fretboard.overlay`), sans capter les
 * clics.
 */
export function NoteNamesLayer({
  visible,
  layout,
  projection,
  target,
  opacity = 1,
  color = 'var(--marker)',
  ink = 'var(--background)',
}: NoteNamesLayerProps): ReactNode {
  const reduceMotion = useReducedMotion()
  const stringIndex = target?.stringIndex ?? null
  const fret = target?.fret ?? null
  const label = useMemo(
    () =>
      stringIndex === null || fret === null
        ? null
        : {
            key: `${stringIndex}:${fret}`,
            point: projection.toPx(layout.position(stringIndex, fret)),
            name: noteName(pitchClassAt(layout.tuning, stringIndex, fret), NOTATION),
          },
    [layout, projection, stringIndex, fret],
  )
  // La taille de l'étiquette d'un impact de frappe, calée sur le repère.
  const fontSize = labelFontSize(layout.markerRadius * 2 * projection.pxPerMm)

  return (
    <AnimatePresence>
      {visible && label && (
        <motion.div
          key={`note-name-${label.key}`}
          data-slot="note-names"
          aria-hidden
          className="pointer-events-none absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity }}
          exit={{ opacity: 0 }}
          transition={{
            duration: reduceMotion ? duration.fast : duration.base,
            ease: ease.outQuart,
          }}
        >
          <span
            data-slot="note-name-hint"
            className="absolute size-0 overflow-visible"
            style={{ left: label.point.x, top: label.point.y }}
          >
            <span className={cn(REVEAL_CENTERED, 'z-10 w-max')} style={{ fontSize }}>
              <motion.span
                className={REVEAL_PILL}
                style={revealPillStyle(color, ink, 14, 45)}
                initial={reduceMotion ? false : { scale: 0.5 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.26, ease: ease.outBack }}
              >
                {label.name}
              </motion.span>
            </span>
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
