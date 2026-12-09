/** Note violette à nimber de l'orbe. */
export interface VioletOrbTarget {
  /** Clé de l'orbe : une par note nimbée (une note double en a deux). */
  key: string
  /** Identifiant de la tentative (`challenge.id`), partagé par les deux notes d'une paire. */
  id: number
  stringIndex: number
  fret: number
}

/**
 * Une orbe et la note qu'elle nimbe. Deux orbes par note violette suffisent :
 * la suivante peut apparaître pendant que la précédente explose encore.
 */
export interface Slot {
  /** Note nimbée (`null` : orbe jamais servie). */
  key: string | null
  /** Tentative de la note (`null` : orbe jamais servie). */
  id: number | null
  stringIndex: number
  fret: number
  active: boolean
  /** Fin de son départ (`performance.now()`) : l'orbe est libre ensuite. */
  freeAt: number
}

export const IDLE_SLOT: Slot = {
  key: null,
  id: null,
  stringIndex: 0,
  fret: 1,
  active: false,
  freeAt: 0,
}
/** Orbes par note violette nimbée en même temps. */
export const ORB_SLOTS = 2
/** Départ sans éclat : l'orbe est libre peu après (voir `VortexOrb`). */
const FADE_FREE_MS = 250

/**
 * Orbes après un changement de note : celles des notes parties s'en vont
 * (elles explosent si la note a été trouvée), chaque nouvelle note violette
 * prend une orbe libre, à défaut celle qui part depuis le plus longtemps.
 */
export function assign(
  slots: readonly Slot[],
  targets: readonly VioletOrbTarget[],
  hitId: number | null,
  leaveMs: number,
  now: number,
): readonly Slot[] {
  const wanted = new Set(targets.map((target) => target.key))
  const next = slots.map((slot) =>
    slot.active && (slot.key === null || !wanted.has(slot.key))
      ? { ...slot, active: false, freeAt: now + (slot.id === hitId ? leaveMs : FADE_FREE_MS) }
      : slot,
  )
  for (const target of targets) {
    if (next.some((slot) => slot.active && slot.key === target.key)) continue
    let pick = next.findIndex((slot) => !slot.active && slot.freeAt <= now)
    if (pick < 0) {
      pick = next.reduce(
        (best, slot, i) =>
          !slot.active && (next[best].active || slot.freeAt < next[best].freeAt) ? i : best,
        0,
      )
    }
    if (next[pick].active) continue
    next[pick] = {
      key: target.key,
      id: target.id,
      stringIndex: target.stringIndex,
      fret: target.fret,
      active: true,
      freeAt: Number.POSITIVE_INFINITY,
    }
  }
  return next
}
