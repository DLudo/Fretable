import { useMemo } from 'react'

import { NOISE_SIZE, noiseDataUrl, useGrain } from './grain'

/**
 * Voile de grain plein écran (portée « Tout l'écran ») : une texture de bruit
 * répétée, en lumière douce, dont la position saute au hasard `fps` fois par
 * seconde (animation CSS par paliers, sans JavaScript à chaque image).
 */
export function GrainOverlay() {
  const grain = useGrain()
  const url = useMemo(() => (grain.scope === 'screen' ? noiseDataUrl() : null), [grain.scope])
  if (grain.scope !== 'screen' || !url || grain.intensity <= 0) return null
  const tile = NOISE_SIZE * grain.size
  // Dix positions par cycle : le cycle dure 10 / fps secondes.
  const duration = grain.fps > 0 ? 10 / grain.fps : 0
  return (
    <div
      aria-hidden
      data-slot="grain-overlay"
      className="pointer-events-none fixed -inset-[256px] z-[60]"
      style={{
        backgroundImage: `url(${url})`,
        backgroundSize: `${tile}px ${tile}px`,
        mixBlendMode: 'soft-light',
        // Plein écran, le grain se voit vite : l'intensité est ramenée à une plage utile.
        opacity: grain.intensity * 0.35,
        imageRendering: 'pixelated',
        animation: duration > 0 ? `grain-shift ${duration}s steps(1) infinite` : undefined,
      }}
    />
  )
}
