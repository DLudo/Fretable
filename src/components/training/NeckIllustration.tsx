import { useCallback, type ReactNode } from 'react'

import type { BoardProjection } from '@/game/fretboard/projection'
import { Fretboard } from '@/components/game/fretboard'
import { cn } from '@/lib/utils'
import { TRAINING_LAYOUT } from './layout'
import { NeckLabelsLayer, type NeckLabel, type NeckLink } from './NeckLabels'

export interface NeckIllustrationProps {
  /** Notes nommées sur le manche (référence stable : déclarées hors du rendu). */
  labels: readonly NeckLabel[]
  links?: readonly NeckLink[]
  /** Taille des étiquettes, en part de celle d'un impact de frappe. */
  scale?: number
  className?: string
}

/**
 * Le manche d'une explication du Learning basics : celui du jeu, cordes à vide
 * comprises, sans note à deviner, les notes du principe nommées dessus.
 */
export function NeckIllustration({
  labels,
  links,
  scale = 0.8,
  className,
}: NeckIllustrationProps): ReactNode {
  const overlay = useCallback(
    (projection: BoardProjection) => (
      <NeckLabelsLayer
        layout={TRAINING_LAYOUT}
        projection={projection}
        labels={labels}
        links={links}
        scale={scale}
      />
    ),
    [labels, links, scale],
  )
  return (
    <div data-slot="neck-illustration" className={cn('relative w-full', className)}>
      <Fretboard layout={TRAINING_LAYOUT} marker={null} overlay={overlay} />
    </div>
  )
}
