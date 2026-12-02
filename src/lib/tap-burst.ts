/** Délai maximal (ms) entre deux clics d'une même rafale. */
export const TAP_BURST_GAP_MS = 400

/**
 * Compteur de clics rapprochés : chaque clic arrivé moins de `gapMs` après le
 * précédent prolonge la rafale ; au `count`-ième, `tap` rend `true` et la
 * rafale repart de zéro. Sert aux raccourcis de test cachés (niveau
 * verrouillé ouvert en trois clics, pièces offertes en cinq).
 */
export function createTapBurst(count: number, gapMs = TAP_BURST_GAP_MS) {
  let taps = 0
  let last = -Infinity
  return {
    tap(now: number): boolean {
      taps = now - last <= gapMs ? taps + 1 : 1
      last = now
      if (taps < count) return false
      taps = 0
      last = -Infinity
      return true
    },
  }
}
