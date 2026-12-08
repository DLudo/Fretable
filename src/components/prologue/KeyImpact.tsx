import { useMemo, useState, type ReactNode } from 'react'
import { useReducedMotion } from 'motion/react'

import { buildRevealProps, randomSalt, revealSeed, RevealEffectHost } from '@/effects'
import { hitImpactEffect } from '@/effects/presets/hit-impact'
import { HIT_TIER_THRESHOLDS } from '@/effects/impact'
import type { PitchClass } from '@/game/music/notes'

/**
 * Temps de réaction prêté à la frappe d'une touche du prologue : celui de la
 * « nova dorée », troisième palier des impacts de frappe, à mi-chemin de ses bornes.
 */
const NOVA_REACTION_MS = Math.round((HIT_TIER_THRESHOLDS.surge + HIT_TIER_THRESHOLDS.nova) / 2)

export interface KeyImpactProps {
  /** Identifiant de la frappe : un nouvel identifiant rejoue l'impact. */
  id: number
  pc: PitchClass
  /** Taille de la touche (px) : l'impact se cale dessus, comme sur un repère du manche. */
  size: number
  onDone?: () => void
}

/**
 * Impact de frappe sur une touche du clavier : la nova dorée du jeu
 * classique, centrée sur la touche, la note jouée en son cœur.
 */
export function KeyImpact({ id, pc, size, onDone }: KeyImpactProps): ReactNode {
  const reducedMotion = useReducedMotion() ?? false
  const [salt] = useState(randomSalt)
  const reveal = useMemo(
    () =>
      buildRevealProps({
        revealId: id,
        pc,
        guess: pc,
        correct: true,
        streak: 1,
        reactionMs: NOVA_REACTION_MS,
        stringIndex: 0,
        fret: 0,
        seed: revealSeed(id, salt),
        geometry: {
          x: size / 2,
          y: size / 2,
          markerSize: size * 0.42,
          pxPerMm: 1,
          stringAngle: 0,
          fretOffsets: [],
          layer: { width: size, height: size },
        },
        reducedMotion,
        onComplete: () => onDone?.(),
      }),
    [id, pc, size, salt, reducedMotion, onDone],
  )
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-visible">
      <RevealEffectHost effect={hitImpactEffect} reveal={reveal} />
    </div>
  )
}
