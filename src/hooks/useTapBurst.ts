import { useRef } from 'react'

import { createTapBurst } from '@/lib/tap-burst'

/**
 * Gestionnaire de clic qui appelle `onBurst` au `count`-ième clic rapproché
 * (voir `createTapBurst`). Rend `undefined` sans `onBurst`.
 */
export function useTapBurst(count: number, onBurst?: () => void): (() => void) | undefined {
  const burst = useRef<ReturnType<typeof createTapBurst> | null>(null)
  if (!onBurst) return undefined
  return () => {
    burst.current ??= createTapBurst(count)
    if (burst.current.tap(performance.now())) onBurst()
  }
}
