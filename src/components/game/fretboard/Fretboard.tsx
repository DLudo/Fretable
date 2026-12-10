import { AnimatePresence, useReducedMotion } from 'motion/react'
import { useId, useMemo, type ReactNode } from 'react'

import { inlaysUnder, type NeckLayout } from '@/game/fretboard/geometry'
import { createProjection, type BoardProjection } from '@/game/fretboard/projection'
import { itemInfo, type ConsumableId } from '@/game/items/catalog'
import { stringNumber } from '@/game/music/tuning'
import { useElementSize } from '@/hooks/useElementSize'
import { cn } from '@/lib/utils'
import { FretNumbers } from './FretNumbers'
import { GhostDot, type GhostTone } from './GhostDot'
import { CoveredInlaysContext } from './inlay-context'
import { MarkerDot } from './MarkerDot'
import { PairLink, PairTouch } from './PairLink'
import { NeckBoard } from './NeckBoard'

/** Note à deviner, affichée par un point sur le manche. */
export interface FretboardMarker {
  /** Identifiant de la note : un nouvel identifiant rejoue l'apparition. */
  id: number
  /** Index de corde (0 = Mi grave). */
  stringIndex: number
  /** Case (1 à 12). */
  fret: number
  /**
   * `assist` : note du coup de pouce, cerclée d'ambre ; `triad` : note d'une triade, en vert acide ;
   * `boss` : nimbée du violet des boss (case fragile de Nightmares Bearer, note double d'Aura Crusher).
   */
  variant?: 'default' | 'assist' | 'triad' | 'boss'
  /** Temps imparti pour répondre (ms) : un anneau se vide autour du point. */
  countdownMs?: number
  /** Échéance de ce délai, sur l'horloge `performance.now()` (défaut : au montage + `countdownMs`). */
  countdownEndsAt?: number
  /** Délai écoulé : l'anneau, vide, passe au gris. */
  countdownSpent?: boolean
  /** Teinte de l'anneau : vert acide (bonus) ou rouge pourpre (gardien). */
  countdownTone?: 'bonus' | 'guardian'
  /** Note au cœur (partie à vies) : un petit cœur gravite autour du point. */
  heart?: boolean
  /** Butin : ce consommable gravite autour du point ; trouvée, la note l'applique. */
  loot?: ConsumableId
  /**
   * Aura Crusher : seconde note d'une note double, sur une corde voisine. Elle
   * porte le même point, et une gélule violette relie les deux.
   */
  pair?: { stringIndex: number; fret: number }
  /**
   * Aura Crusher : l'une des deux notes vient d'être jouée (`main` : celle de
   * `stringIndex`/`fret`, `pair` : sa voisine), à l'instant `at` ; une onde
   * part de son point et s'éteint en `windowMs`, le temps de jouer l'autre.
   */
  pairTouch?: { which: 'main' | 'pair'; at: number; windowMs: number }
}

/** Note à venir, montrée en filigrane (gris) : suite d'une triade, forme de gamme. */
export interface FretboardGhost {
  /** Clé stable (la position, en général) : une note qui reste ne réapparaît pas. */
  key: string
  stringIndex: number
  fret: number
  /** Aspect (voir `GhostTone`) : à venir, de la triade, jouée juste ou manquée. */
  tone?: GhostTone
  /** Délai d'apparition (s), pour égrener les notes. */
  delay?: number
}

const NO_GHOSTS: readonly FretboardGhost[] = []

export interface FretboardProps {
  layout: NeckLayout
  /** Note à deviner ; `null` = pas de point (une révélation se joue à cet endroit). */
  marker: FretboardMarker | null
  /** Notes à venir, en filigrane, sous la note à deviner. */
  ghosts?: readonly FretboardGhost[]
  /** Calque HTML posé au-dessus du manche, en px ; reçoit la projection mm → px. */
  overlay?: (projection: BoardProjection) => ReactNode
  /**
   * Calque HTML glissé entre le bois et les notes (l'orbe des notes violettes) :
   * il recouvre le manche, mais la note et son anneau restent par-dessus.
   */
  underlay?: (projection: BoardProjection) => ReactNode
  /** Numéros de cases le long du manche (défaut : `true`). */
  showFretNumbers?: boolean
  className?: string
}

/** Taille visée des numéros de cases à l'écran (px), bornée en mm pour tenir dans la marge. */
const FRET_NUMBER_PX = 11
const FRET_NUMBER_MM = { min: 3, max: 8 }

/** Aucun repère recouvert (référence stable : le calque des repères ne se redessine pas). */
const NO_INLAY: readonly string[] = []

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * Manche de guitare réaliste (cases 1 à 12), dessiné en millimètres et mis à
 * l'échelle par le navigateur, à l'horizontale, numéros de cases dessous. Le
 * calque `overlay` reçoit la projection mm → px pour y placer des éléments
 * HTML exactement sur le manche.
 *
 * Deux SVG superposés, au même viewBox : le bois (`fretboard-svg`), puis les
 * notes (`fretboard-notes`). Entre les deux, le calque `underlay`.
 */
export function Fretboard({
  layout,
  marker,
  ghosts = NO_GHOSTS,
  overlay,
  underlay,
  showFretNumbers = true,
  className,
}: FretboardProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const reduceMotion = useReducedMotion() ?? false
  const [svgRef, size] = useElementSize<SVGSVGElement>()
  const vb = layout.viewBox

  const projection = useMemo(
    () =>
      createProjection(
        { x: vb.x, y: vb.y, width: vb.width, height: vb.height },
        size.width,
        size.height,
      ),
    [vb.x, vb.y, vb.width, vb.height, size.width, size.height],
  )

  // Arrondi au quart de mm : les numéros ne se redessinent qu'à des paliers de taille.
  const fretNumberSize =
    projection.pxPerMm > 0
      ? Math.round(
          clamp(FRET_NUMBER_PX / projection.pxPerMm, FRET_NUMBER_MM.min, FRET_NUMBER_MM.max) * 4,
        ) / 4
      : FRET_NUMBER_MM.min

  const position = marker ? layout.position(marker.stringIndex, marker.fret) : null
  const pairPosition = marker?.pair
    ? layout.position(marker.pair.stringIndex, marker.pair.fret)
    : null
  const touched = marker?.pairTouch
    ? marker.pairTouch.which === 'pair'
      ? pairPosition
      : position
    : null
  const haloId = `${uid}-marker-halo`
  const triadGlowId = `${uid}-triad-glow`
  const violetGlowId = `${uid}-violet-glow`

  // Repère recouvert par le point à deviner : estompé, puis rétabli quand il
  // repart. Les notes en filigrane, petits cercles évidés posés sur les cordes,
  // l'effleurent tout au plus sans le masquer. La clé ne change qu'avec la position.
  const spot = marker ? `${marker.stringIndex}:${marker.fret}` : null
  const covered = useMemo(() => {
    if (!spot) return NO_INLAY
    const [s, f] = spot.split(':').map(Number)
    const ids = inlaysUnder(layout.inlays, layout.position(s, f), layout.markerRadius).map(
      (inlay) => inlay.id,
    )
    return ids.length > 0 ? ids : NO_INLAY
  }, [layout, spot])

  return (
    <div data-slot="fretboard" className={cn('relative w-full', className)}>
      <svg
        ref={svgRef}
        data-slot="fretboard-svg"
        role="img"
        aria-label="Manche de guitare, cases 1 à 12"
        viewBox={`${vb.x} ${vb.y} ${vb.width} ${vb.height}`}
        preserveAspectRatio="xMidYMid meet"
        // Les halos des notes du bord (Mi aigu, Mi grave) débordent du manche sans être rognés.
        className="block h-auto w-full overflow-visible"
        style={{ aspectRatio: vb.width / vb.height }}
      >
        {showFretNumbers && <FretNumbers layout={layout} fontSize={fretNumberSize} />}
        <CoveredInlaysContext value={covered}>
          <NeckBoard layout={layout} uid={uid} />
        </CoveredInlaysContext>
      </svg>

      {underlay && size.width > 0 && (
        <div
          data-slot="fretboard-underlay"
          className="pointer-events-none absolute inset-0 overflow-visible"
        >
          {underlay(projection)}
        </div>
      )}

      <svg
        data-slot="fretboard-notes"
        aria-hidden
        viewBox={`${vb.x} ${vb.y} ${vb.width} ${vb.height}`}
        preserveAspectRatio="xMidYMid meet"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      >
        <g>
          <defs>
            <radialGradient id={haloId}>
              <stop offset={0.45} style={{ stopColor: 'var(--marker-halo)', stopOpacity: 1 }} />
              <stop offset={1} style={{ stopColor: 'var(--marker-halo)', stopOpacity: 0 }} />
            </radialGradient>
            <radialGradient id={triadGlowId}>
              <stop offset={0.25} style={{ stopColor: 'var(--triad-glow)', stopOpacity: 1 }} />
              <stop offset={1} style={{ stopColor: 'var(--triad-glow)', stopOpacity: 0 }} />
            </radialGradient>
            <radialGradient id={violetGlowId}>
              <stop
                offset={0.25}
                style={{ stopColor: 'var(--boss-violet-glow)', stopOpacity: 1 }}
              />
              <stop offset={1} style={{ stopColor: 'var(--boss-violet-glow)', stopOpacity: 0 }} />
            </radialGradient>
          </defs>
          <g data-slot="fretboard-ghosts">
            <AnimatePresence>
              {ghosts.map((ghost) => {
                const at = layout.position(ghost.stringIndex, ghost.fret)
                return (
                  <GhostDot
                    key={ghost.key}
                    cx={at.x}
                    cy={at.y}
                    r={layout.markerRadius}
                    tone={ghost.tone}
                    triadGlowId={triadGlowId}
                    violetGlowId={violetGlowId}
                    delay={ghost.delay}
                    reduceMotion={reduceMotion}
                  />
                )
              })}
            </AnimatePresence>
          </g>
          <AnimatePresence>
            {marker && position && pairPosition && (
              <PairLink
                key={`${marker.id}-link`}
                from={position}
                to={pairPosition}
                r={layout.markerRadius}
                reduceMotion={reduceMotion}
              />
            )}
          </AnimatePresence>
          <AnimatePresence>
            {marker && pairPosition && (
              <MarkerDot
                key={`${marker.id}-pair`}
                cx={pairPosition.x}
                cy={pairPosition.y}
                r={layout.markerRadius}
                haloId={haloId}
                triadGlowId={triadGlowId}
                violetGlowId={violetGlowId}
                variant={marker.variant}
                reduceMotion={reduceMotion}
              />
            )}
            {marker && position && (
              <MarkerDot
                key={marker.id}
                cx={position.x}
                cy={position.y}
                r={layout.markerRadius}
                haloId={haloId}
                triadGlowId={triadGlowId}
                violetGlowId={violetGlowId}
                variant={marker.variant}
                countdownMs={marker.countdownMs}
                countdownEndsAt={marker.countdownEndsAt}
                countdownSpent={marker.countdownSpent}
                countdownTone={marker.countdownTone}
                heart={marker.heart}
                loot={marker.loot}
                reduceMotion={reduceMotion}
              />
            )}
          </AnimatePresence>
          {marker?.pairTouch && touched && (
            <PairTouch
              key={marker.pairTouch.at}
              cx={touched.x}
              cy={touched.y}
              r={layout.markerRadius}
              windowMs={marker.pairTouch.windowMs}
              reduceMotion={reduceMotion}
            />
          )}
        </g>
      </svg>

      {overlay && size.width > 0 && (
        <div
          data-slot="fretboard-overlay"
          className="pointer-events-none absolute inset-0 overflow-visible"
        >
          {overlay(projection)}
        </div>
      )}

      <p className="sr-only" aria-live="polite">
        {marker
          ? `Note à trouver : corde ${stringNumber(layout.tuning, marker.stringIndex)}, case ${marker.fret}` +
            // Note à délai (triade, parcours de gamme) : l'anneau ne se voit pas, il se dit.
            (marker.countdownMs ? `, en ${Math.round(marker.countdownMs / 1000)} secondes` : '') +
            (marker.pair
              ? `, en même temps que corde ${stringNumber(layout.tuning, marker.pair.stringIndex)}, case ${marker.pair.fret}`
              : '') +
            (marker.heart ? ', elle rend une vie' : '') +
            (marker.loot ? `, elle rapporte : ${itemInfo(marker.loot).name}` : '')
          : ''}
      </p>
    </div>
  )
}
