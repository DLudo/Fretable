import type { ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'
import { duration, spring } from '@/theme/motion'

export interface ItemChipProps {
  /** `false` : la pastille s'efface. */
  active: boolean
  icon: LucideIcon
  /** Texte visible à côté de l'icône (« ×2 »). */
  value: string
  /** Ce que la pastille dit aux lecteurs d'écran. */
  label: string
  /** Fond et texte de la pastille (classes de couleur). */
  tone: string
  /** `data-slot` de la pastille. */
  slot: string
  className?: string
}

/**
 * Pastille d'un consommable actif pour toute la partie, à côté du score :
 * lampes en surchauffe (score ×2), partition (notes fragiles ×2), médiator
 * neuf (une seconde chance, jusqu'à ce qu'il serve), cordes neuves (jusqu'au
 * premier danger).
 */
export function ItemChip({
  active,
  icon: Icon,
  value,
  label,
  tone,
  slot,
  className,
}: ItemChipProps): ReactNode {
  const reduceMotion = useReducedMotion()
  return (
    <AnimatePresence>
      {active && (
        <motion.span
          data-slot={slot}
          className={cn(
            'inline-flex items-center gap-1 rounded-full py-0.5 pr-2 pl-1.5 text-[0.7rem] leading-none font-semibold whitespace-nowrap',
            tone,
            className,
          )}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6, transition: { duration: duration.fast } }}
          transition={reduceMotion ? { duration: duration.fast } : spring.bouncy}
        >
          <Icon aria-hidden className="size-3.5" />
          <span className="sr-only">{label} </span>
          {value}
        </motion.span>
      )}
    </AnimatePresence>
  )
}
