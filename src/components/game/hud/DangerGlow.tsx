import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/lib/utils'

export interface DangerGlowProps {
  /** Allumé : la partie est en danger (fin du chrono, dernier cœur, vie basse) et en cours. */
  active: boolean
  /** Danger imminent : la pulsation s'accélère et s'intensifie. */
  critical?: boolean
}

/**
 * Liseré rouge qui pulse sur tout le pourtour de l'écran quand la partie est en
 * danger : dernier quart du chrono (`LevelTimer`), dernier cœur d'un gardien
 * (`LevelHud`), vie basse face au boss final (`BossHud`).
 *
 * Purement décoratif et non bloquant (`pointer-events: none`). Côté perfs, rien
 * n'est repeint en partie : l'ombre intérieure est peinte une fois sur un calque
 * à part, et seule son opacité est animée, en CSS, par le compositeur. React ne
 * touche au nœud qu'au franchissement des seuils (data-attributs).
 * `prefers-reduced-motion` : le liseré reste fixe, sans pulsation (voir `index.css`).
 *
 * Rendu dans `body` : un ancêtre transformé ne peut pas en rogner le cadre.
 */
export function DangerGlow({ active, critical = false }: DangerGlowProps): ReactNode {
  if (typeof document === 'undefined') return null
  return createPortal(
    <div
      aria-hidden
      data-slot="danger-glow"
      data-active={active || undefined}
      data-critical={(active && critical) || undefined}
      className={cn('danger-glow pointer-events-none fixed inset-0 z-40')}
    >
      <div className="danger-glow-ring absolute inset-0" />
    </div>,
    document.body,
  )
}
