/** Note violette à nimber de l'orbe. */
export interface VioletOrbTarget {
  /** Identifiant de la note (`challenge.id`). */
  id: number
  stringIndex: number
  fret: number
}

/**
 * Une orbe et la note qu'elle nimbe. Deux orbes suffisent : une note violette
 * peut apparaître pendant que la précédente explose encore.
 */
export interface Slot {
  /** Note nimbée (`null` : orbe jamais servie). */
  id: number | null
  stringIndex: number
  fret: number
  active: boolean
  /** Fin de son départ (`performance.now()`) : l'orbe est libre ensuite. */
  freeAt: number
}

export const IDLE_SLOT: Slot = { id: null, stringIndex: 0, fret: 1, active: false, freeAt: 0 }
export const ORB_SLOTS = 2
/** Départ sans éclat : l'orbe est libre peu après (voir `VortexOrb`). */
const FADE_FREE_MS = 250

/**
 * Orbes après un changement de note : celle de la note partie s'en va (elle
 * explose si la note a été trouvée), la nouvelle note violette prend une orbe
 * libre, à défaut celle qui part depuis le plus longtemps.
 */
export function assign(
  slots: readonly Slot[],
  target: VioletOrbTarget | null,
  hitId: number | null,
  leaveMs: number,
  now: number,
): readonly Slot[] {
  const next = slots.map((slot) =>
    slot.active && slot.id !== target?.id
      ? { ...slot, active: false, freeAt: now + (slot.id === hitId ? leaveMs : FADE_FREE_MS) }
      : slot,
  )
  if (!target || next.some((slot) => slot.active && slot.id === target.id)) return next
  let pick = next.findIndex((slot) => !slot.active && slot.freeAt <= now)
  if (pick < 0) {
    pick = next.reduce((best, slot, i) => (slot.freeAt < next[best].freeAt ? i : best), 0)
  }
  next[pick] = {
    id: target.id,
    stringIndex: target.stringIndex,
    fret: target.fret,
    active: true,
    freeAt: Number.POSITIVE_INFINITY,
  }
  return next
}
