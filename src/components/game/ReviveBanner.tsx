import type { ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { HeartPulse } from 'lucide-react'

import { cn } from '@/lib/utils'
import { duration, ease, spring } from '@/theme/motion'

/** Ce que le médiator neuf vient de rendre : temps, vies, ou part de la vie (boss). */
export interface RevivalNotice {
  id: number
  bonusMs?: number
  lives?: number
  /** Contre le boss : part de la vie maximale rendue (0,5 : la moitié). */
  lifeShare?: number
}

export interface ReviveBannerProps {
  /** Annonce du médiator neuf en cours ; `null` : rien à annoncer. */
  revival: RevivalNotice | null
  className?: string
}

/**
 * Annonce du médiator neuf, en haut de la scène : le joueur se relève, avec le
 * temps et les vies rendus. Visible le temps de la pause qui la porte
 * (`ITEM_RULES.pick.introMs`), sans capter les clics.
 */
export function ReviveBanner({ revival, className }: ReviveBannerProps): ReactNode {
  const reduceMotion = useReducedMotion()
  const seconds = Math.round((revival?.bonusMs ?? 0) / 1000)
  const lives = revival?.lives ?? 0
  const lifeShare = revival?.lifeShare ?? 0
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
          {lives > 0 && (
            <span data-slot="revive-banner-lives" className="font-semibold tabular-nums">
              +{lives} {lives > 1 ? 'vies' : 'vie'}
            </span>
          )}
          {lifeShare > 0 && (
            <span data-slot="revive-banner-life" className="font-semibold tabular-nums">
              vie à {Math.round(lifeShare * 100)} %
            </span>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
