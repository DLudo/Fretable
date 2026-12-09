import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'

import { impactQuality } from '@/effects/impact'
import { snapshotSvg, useOrbTuning, VortexOrb, type OrbBackdrop } from '@/effects/orb'
import type { NeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import type { GuessResult } from '@/game/engine/types'
import { assign, IDLE_SLOT, ORB_SLOTS, type Slot, type VioletOrbTarget } from './violet-orbs'

export interface VioletOrbLayerProps {
  layout: NeckLayout
  projection: BoardProjection
  /**
   * Notes violettes en attente (deux pour une note double) ; vide : aucune
   * (les orbes précédentes s'en vont). Référence stable tant qu'elles restent.
   */
  targets: readonly VioletOrbTarget[]
  /** Orbes disponibles : deux par note violette nimbée en même temps. */
  capacity?: number
  /** Dernière tentative : trouvée, la note fait exploser son orbe ; sinon, l'orbe se dissipe. */
  result: GuessResult | null
  /** WebGL indisponible : le manche garde le halo violet classique. */
  onUnsupported?: (unsupported: boolean) => void
}

/** Instantané du bois du manche : la part que l'orbe tord, prise une fois par taille. */
function useNeckSnapshot(
  host: RefObject<HTMLDivElement | null>,
  width: number,
  height: number,
): OrbBackdrop | null {
  const [backdrop, setBackdrop] = useState<OrbBackdrop | null>(null)
  useEffect(() => {
    const svg = host.current
      ?.closest('[data-slot="fretboard"]')
      ?.querySelector<SVGSVGElement>('svg[data-slot="fretboard-svg"]')
    if (!svg || width === 0 || height === 0) return
    let cancelled = false
    const scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
    void snapshotSvg(svg, scale).then((image) => {
      if (!cancelled) setBackdrop(image && { image, scale })
    })
    return () => {
      cancelled = true
    }
  }, [host, width, height])
  return backdrop
}

/**
 * Orbe tourbillonnante des notes violettes (case fragile de Nightmares
 * Bearer, note double d'Aura Crusher et sa voisine), à la place de l'ancien halo : glissée entre le bois et la note
 * (`Fretboard`, calque `underlay`), elle explose quand la note est trouvée et
 * se dissipe sinon.
 *
 * Monté dès l'écran de jeu, avant le décompte, pour que les shaders soient
 * compilés avant la première note violette. La qualité suit la machine
 * (`impactQuality`), comme les impacts de frappe.
 */
export function VioletOrbLayer({
  layout,
  projection,
  targets,
  capacity = ORB_SLOTS,
  result,
  onUnsupported,
}: VioletOrbLayerProps): ReactNode {
  const config = useOrbTuning()
  const [quality] = useState(() => impactQuality())
  const host = useRef<HTMLDivElement>(null)
  const backdrop = useNeckSnapshot(host, projection.width, projection.height)
  const [slots, setSlots] = useState<readonly Slot[]>(() => Array(capacity).fill(IDLE_SLOT))

  // Trouvée ? Lu au départ de l'orbe : la tentative arrive avec le retrait de la note.
  const hitId = result?.correct ? result.id : null
  const leaveMs = config.burst.anticipationMs + config.burst.durationMs

  // La note change : on réattribue les orbes pendant le rendu (pas d'effet en
  // cascade), l'horloge lue au moment du changement.
  const [seen, setSeen] = useState<readonly VioletOrbTarget[] | null>(null)
  if (targets !== seen) {
    setSeen(targets)
    setSlots((current) => assign(current, targets, hitId, leaveMs, performance.now()))
  }

  // Sans WebGL : signalé une fois, le manche reprend le halo classique.
  const unsupported = useRef(new Set<number>())
  const report = useMemo(
    () =>
      Array.from({ length: capacity }, (_, i) => (value: boolean) => {
        if (value) unsupported.current.add(i)
        else unsupported.current.delete(i)
        onUnsupported?.(unsupported.current.size > 0)
      }),
    [onUnsupported, capacity],
  )

  const noteRadius = layout.markerRadius * projection.pxPerMm
  return (
    <div ref={host} data-slot="violet-orb-layer" className="absolute inset-0">
      {slots.map((slot, i) => {
        const at = projection.toPx(layout.position(slot.stringIndex, slot.fret))
        return (
          <VortexOrb
            key={i}
            active={slot.active}
            outcome={slot.id !== null && slot.id === hitId ? 'burst' : 'fade'}
            x={at.x}
            y={at.y}
            noteRadius={noteRadius}
            config={config}
            quality={quality}
            backdrop={backdrop}
            onUnsupported={report[i]}
          />
        )
      })}
    </div>
  )
}
