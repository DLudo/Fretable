import type { ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { HeartPulse } from 'lucide-react'

import type { Revival } from '@/game/engine/types'
import { cn } from '@/lib/utils'
import { duration, ease, spring } from '@/theme/motion'

export interface ReviveBannerProps {
  /** Annonce du médiator neuf en cours ; elle dure tant que le temps est figé. */
  revival: Revival | null
  className?: string
}

/**
 * Annonce du médiator neuf, en haut de la scène : le joueur se relève, avec le
 * temps et les vies rendus. Visible le temps de la pause qui la porte
 * (`ITEM_RULES.pick.introMs`), sans capter les clics.
 */
export function ReviveBanner({ revival, className }: ReviveBannerProps): ReactNode {
  const reduceMotion = useReducedMotion()
  const seconds = revival ? Math.round(revival.bonusMs / 1000) : 0
  return (
    <AnimatePresence>
      {revival && (
        <motion.div
          key={revival.id}
          data-slot="revive-banner"
          role="status"
          className={cn(
            'flex items-center gap-2 rounded-full bg-feedback-success py-1.5 pr-4 pl-3 text-sm whitespace-nowrap text-feedback-success-foreground shadow-[0_6px_24px_-6px_var(--feedback-success)] short:py-1 short:text-xs',
            className,
          )}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.85 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, transition: { duration: duration.base, ease: ease.inQuad } }}
          transition={reduceMotion ? { duration: duration.fast } : spring.bouncy}
        >
          <HeartPulse aria-hidden className="size-4" />
          <span className="font-semibold">Médiator neuf</span>
          <span>seconde chance</span>
          {seconds > 0 && (
            <span data-slot="revive-banner-bonus" className="font-semibold tabular-nums">
              +{seconds} s
            </span>
          )}
          {revival.lives > 0 && (
            <span data-slot="revive-banner-lives" className="font-semibold tabular-nums">
              +{revival.lives} {revival.lives > 1 ? 'vies' : 'vie'}
            </span>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
