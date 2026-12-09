import { useMemo, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

import { labelFontSize, REVEAL_CENTERED, REVEAL_PILL, revealPillStyle } from '@/effects/kit'
import { NOTATION } from '@/game/config'
import type { NeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { noteName } from '@/game/music/notes'
import { pitchClassAt } from '@/game/music/tuning'
import { cn } from '@/lib/utils'
import { duration, ease } from '@/theme/motion'

export interface NoteNamesLayerProps {
  /** `false` : les noms s'effacent. */
  visible: boolean
  layout: NeckLayout
  projection: BoardProjection
  /** Case de la note à deviner (« corde:case ») : son nom ressort, à la couleur du repère. */
  highlight?: string | null
  /** Une seule case (« corde:case ») à nommer, plutôt que tout le manche. */
  only?: string | null
  /** Opacité visée du calque (initiation : le nom s'estompe à mesure des réussites). */
  opacity?: number
  /**
   * Une seule note : couleurs de sa pastille et de son texte (expressions CSS),
   * celles du repère par défaut ; Hope Smasher y met le violet des boss.
   */
  color?: string
  ink?: string
}

/** Cases dont le nom s'inscrit : toutes celles du manche dessiné. */
const FRETS = Array.from({ length: 12 }, (_, i) => i + 1)

/**
 * Cordes neuves : le nom de chaque note, inscrit sur toutes les cases du
 * manche, discret pour laisser lire la note à deviner par-dessus. Calque HTML
 * posé sur le manche (voir `Fretboard.overlay`), sans capter les clics.
 */
export function NoteNamesLayer({
  visible,
  layout,
  projection,
  highlight = null,
  only = null,
  opacity = 1,
  color = 'var(--marker)',
  ink = 'var(--background)',
}: NoteNamesLayerProps): ReactNode {
  const reduceMotion = useReducedMotion()
  const labels = useMemo(
    () =>
      layout.strings.flatMap((_, stringIndex) =>
        FRETS.map((fret) => ({
          key: `${stringIndex}:${fret}`,
          point: projection.toPx(layout.position(stringIndex, fret)),
          name: noteName(pitchClassAt(layout.tuning, stringIndex, fret), NOTATION),
        })),
      ),
    [layout, projection],
  )
  const target = highlight
  // Assez petit pour tenir entre deux cordes, assez grand pour se lire.
  const fontSize = Math.max(8, Math.min(13, layout.markerRadius * projection.pxPerMm * 0.9))
  // Une seule note : la taille de l'étiquette d'un impact de frappe, calée sur le repère.
  const hintSize = labelFontSize(layout.markerRadius * 2 * projection.pxPerMm)

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={only === null ? 'note-names' : `note-name-${only}`}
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
          {only === null
            ? labels.map(({ key, point, name }) => (
                <span
                  key={key}
                  data-target={key === target || undefined}
                  className={cn(
                    'absolute -translate-x-1/2 -translate-y-1/2 rounded-full px-1 leading-tight font-semibold whitespace-nowrap transition-transform',
                    key === target
                      ? 'z-10 scale-150 bg-marker text-background shadow-[0_0_12px_var(--marker)]'
                      : 'bg-background/75 text-foreground',
                  )}
                  style={{ left: point.x, top: point.y, fontSize }}
                >
                  {name}
                </span>
              ))
            : // Une seule note nommée (coup de main) : l'étiquette du cœur d'un
              // impact de frappe, même taille et même pastille, à la couleur du repère
              // (ou à celle qu'on lui donne).
              labels
                .filter(({ key }) => key === only)
                .map(({ key, point, name }) => (
                  <span
                    key={key}
                    data-slot="note-name-hint"
                    className="absolute size-0 overflow-visible"
                    style={{ left: point.x, top: point.y }}
                  >
                    <span
                      className={cn(REVEAL_CENTERED, 'z-10 w-max')}
                      style={{ fontSize: hintSize }}
                    >
                      <motion.span
                        className={REVEAL_PILL}
                        style={revealPillStyle(color, ink, 14, 45)}
                        initial={reduceMotion ? false : { scale: 0.5 }}
                        animate={{ scale: 1 }}
                        transition={{ duration: 0.26, ease: ease.outBack }}
                      >
                        {name}
                      </motion.span>
                    </span>
                  </span>
                ))}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
