import type { CSSProperties, ReactNode } from 'react'

import type { NeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { positionKey, type BoardPosition, type Mastery } from '@/game/stats'
import { cn } from '@/lib/utils'
import { heatColor, LEVEL_LABEL, masteryFacts, positionName } from './heatmap'

export interface FretboardHeatmapProps {
  layout: NeckLayout
  projection: BoardProjection
  positions: readonly BoardPosition[]
  /** Maîtrise des cases jouées (clé `positionKey`), d'après les dernières parties. */
  masteries: ReadonlyMap<string, Mastery>
  selected: BoardPosition | null
  onSelect: (position: BoardPosition) => void
}

/**
 * Carte de chaleur posée sur le manche (calque `overlay` de `Fretboard`) : une
 * pastille par case, colorée selon sa maîtrise. Pleine quand la case est
 * jugée, pâle tant qu'elle reste à confirmer, simple cercle pointillé tant
 * qu'elle n'a jamais été demandée. Chaque pastille se sélectionne pour son détail.
 */
export function FretboardHeatmap({
  layout,
  projection,
  positions,
  masteries,
  selected,
  onSelect,
}: FretboardHeatmapProps): ReactNode {
  // Plus petites que le repère du jeu : les repères de case (3, 5, 7, 9, 12) restent visibles.
  const size = Math.min(24, Math.max(12, layout.markerRadius * 2 * projection.pxPerMm * 0.72))
  return (
    <div data-slot="stats-heatmap" className="absolute inset-0">
      {positions.map((position) => {
        const key = positionKey(position)
        const mastery = masteries.get(key)
        const level = mastery?.level ?? 'unplayed'
        const { x, y } = projection.toPx(layout.position(position.stringIndex, position.fret))
        const isSelected =
          selected?.stringIndex === position.stringIndex && selected.fret === position.fret
        const color = mastery ? heatColor(mastery.score) : null
        const dot = level === 'unplayed' ? size * 0.7 : size
        const paint: CSSProperties =
          color === null
            ? {}
            : level === 'unsettled'
              ? { background: `color-mix(in oklab, ${color} 40%, transparent)`, borderColor: color }
              : { background: color }
        const style: CSSProperties = { left: x, top: y, width: dot, height: dot, ...paint }
        return (
          <button
            key={key}
            type="button"
            data-slot="stats-heatmap-cell"
            data-level={level}
            data-string={position.stringIndex}
            data-fret={position.fret}
            aria-pressed={isSelected}
            aria-label={`${positionName(layout, position)} : ${LEVEL_LABEL[level]}${
              mastery ? `, ${masteryFacts(mastery)}` : ''
            }`}
            onClick={() => onSelect(position)}
            style={style}
            className={cn(
              'pointer-events-auto absolute -translate-1/2 cursor-pointer rounded-full transition-[scale,box-shadow] duration-150 outline-none hover:scale-115 focus-visible:ring-2 focus-visible:ring-ring',
              level === 'unplayed'
                ? 'border border-dashed border-muted-foreground/50'
                : level === 'unsettled'
                  ? 'border-[1.5px]'
                  : 'border-2 border-fretboard-edge',
              isSelected &&
                'z-10 scale-125 ring-2 ring-foreground ring-offset-2 ring-offset-fretboard hover:scale-125',
            )}
          />
        )
      })}
    </div>
  )
}
