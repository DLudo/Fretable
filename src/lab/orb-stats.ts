import { useSyncExternalStore } from 'react'

import type { OrbStats } from '@/effects/orb'

/**
 * Dernier relevé de coût de l'orbe, publié deux fois par seconde : seul le
 * panneau qui l'affiche se redessine, pas tout le lab.
 */
let stats: OrbStats | null = null
const listeners = new Set<() => void>()

export function publishOrbStats(next: OrbStats | null): void {
  stats = next
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useOrbStats(): OrbStats | null {
  return useSyncExternalStore(
    subscribe,
    () => stats,
    () => null,
  )
}
