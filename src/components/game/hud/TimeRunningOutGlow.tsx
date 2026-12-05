import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/lib/utils'

export interface TimeRunningOutGlowProps {
  /** Allumé : il reste un quart du temps ou moins, et le chrono court. */
  active: boolean
  /** Dernières secondes : la pulsation s'accélère et s'intensifie. */
  critical: boolean
}

/**
 * Liseré rouge qui pulse sur tout le pourtour de l'écran quand le temps s'épuise.
 *
 * Purement décoratif et non bloquant (`pointer-events: none`). Côté perfs, rien
 * n'est repeint en partie : l'ombre intérieure est peinte une fois sur un calque
 * à part, et seule son opacité est animée, en CSS, par le compositeur. React ne
 * touche au nœud qu'au franchissement des seuils (data-attributs).
 * `prefers-reduced-motion` : le liseré reste fixe, sans pulsation (voir `index.css`).
 *
 * Rendu dans `body` : un ancêtre transformé ne peut pas en rogner le cadre.
 */
export function TimeRunningOutGlow({ active, critical }: TimeRunningOutGlowProps): ReactNode {
  if (typeof document === 'undefined') return null
  return createPortal(
    <div
      aria-hidden
      data-slot="time-glow"
      data-active={active || undefined}
      data-critical={(active && critical) || undefined}
      className={cn('time-glow pointer-events-none fixed inset-0 z-40')}
    >
      <div className="time-glow-ring absolute inset-0" />
    </div>,
    document.body,
  )
}
