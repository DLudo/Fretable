import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useReducedMotion } from 'motion/react'

import type { GuessResult } from '@/game/engine/types'
import type { NeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { revealGeometry, revealIntensity } from '../reveal-props'
import {
  HitImpactEngine,
  IMPACT_BUDGETS,
  IMPACT_REACH,
  impactQuality,
  type ImpactQuality,
  type ImpactSpec,
} from './engine'
import { resolvePalette } from './palette'
import { hitTier } from './tiers'

/** Un impact à jouer : chaque nouvel `id` le déclenche. */
export type ImpactTrigger = ImpactSpec & { id: number }

export interface HitImpactCanvasProps {
  /** Taille du calque (px). */
  width: number
  height: number
  trigger: ImpactTrigger | null
  /** Diamètre de repère le plus grand attendu (px) : fixe la marge du canvas. */
  markerSize: number
  /** Palier de qualité ; par défaut déduit de la machine. */
  quality?: ImpactQuality
}

/**
 * Canvas des impacts de frappe, posé sur le calque du manche et débordant
 * d'une marge suffisante pour l'impact le plus large. Le moteur est créé une
 * fois ; changer de taille ne fait que redimensionner le canvas.
 */
export function HitImpactCanvas({
  width,
  height,
  trigger,
  markerSize,
  quality,
}: HitImpactCanvasProps): ReactNode {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<HitImpactEngine | null>(null)
  const bleed = Math.ceil((markerSize * IMPACT_REACH * 1.15) / 2)
  const level = quality ?? impactQuality()

  useEffect(() => {
    const canvas = canvasRef.current
    const host = canvas?.parentElement
    if (!canvas || !host) return
    const engine = new HitImpactEngine(canvas, resolvePalette(host), IMPACT_BUDGETS[level], bleed)
    engineRef.current = engine
    return () => {
      engine.dispose()
      engineRef.current = null
    }
  }, [level, bleed])

  useEffect(() => {
    engineRef.current?.resize(width, height)
  }, [width, height, level, bleed])

  const played = useRef<number | null>(null)
  useEffect(() => {
    if (!trigger || played.current === trigger.id) return
    played.current = trigger.id
    engineRef.current?.play(trigger)
  }, [trigger])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-slot="hit-impact"
      className="pointer-events-none absolute"
      style={{ left: -bleed, top: -bleed, width: width + bleed * 2, height: height + bleed * 2 }}
    />
  )
}

export interface HitImpactLayerProps {
  /** Dernière tentative : une bonne réponse déclenche un impact gradué selon son temps de réaction. */
  result: GuessResult | null
  layout: NeckLayout
  projection: BoardProjection
  quality?: ImpactQuality
}

/**
 * Impact de frappe des bonnes réponses, gradué par le temps de réaction
 * (`hitTier`) : éclat sobre pour une réponse lente, déflagration pour un coup
 * critique. Il passe sous les révélations, qui gardent l'étiquette lisible.
 * En mouvement réduit, rien n'est joué : la révélation suffit.
 */
export function HitImpactLayer({
  result,
  layout,
  projection,
  quality,
}: HitImpactLayerProps): ReactNode {
  const reducedMotion = useReducedMotion() ?? false
  const markerSize = layout.markerRadius * 2 * projection.pxPerMm

  // Un redimensionnement recalcule le déclencheur, mais le canvas ne rejoue jamais un même `id`.
  const trigger = useMemo<ImpactTrigger | null>(() => {
    if (!result?.correct || reducedMotion) return null
    const tier = hitTier(result.reactionMs)
    if (!tier) return null
    const { challenge } = result
    const geometry = revealGeometry(layout, projection, challenge.stringIndex, challenge.fret)
    return {
      id: result.id,
      tier,
      x: geometry.x,
      y: geometry.y,
      markerSize: geometry.markerSize,
      intensity: revealIntensity(true, result.streak),
      seed: result.id * 2654435761,
    }
  }, [result, reducedMotion, layout, projection])

  if (reducedMotion) return null
  return (
    <HitImpactCanvas
      width={projection.width}
      height={projection.height}
      trigger={trigger}
      markerSize={markerSize}
      quality={quality}
    />
  )
}
