import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Gauge } from 'lucide-react'

import type { Challenge } from '@/game/engine/types'
import { cn } from '@/lib/utils'
import { duration, ease, spring } from '@/theme/motion'

/** Durée de l'annonce (ms). */
const BANNER_MS = 1600

export interface TunerBannerProps {
  /** Note à deviner : l'annonce paraît quand le tuner la fait revenir à l'octave. */
  challenge: Challenge | null
  className?: string
}

/**
 * Annonce du tuner, en haut de la scène : la note ratée revient, une octave
 * plus haut ou plus bas. Elle ne la nomme pas : au joueur de s'en souvenir.
 * Brève, sans capter les clics.
 */
export function TunerBanner({ challenge, className }: TunerBannerProps): ReactNode {
  const reduceMotion = useReducedMotion()
  const returned = challenge?.octave ? challenge : null
  const [shown, setShown] = useState<Challenge | null>(null)
  const [tracked, setTracked] = useState<Challenge | null>(null)
  if (returned !== tracked) {
    setTracked(returned)
    if (returned) setShown(returned)
  }

  useEffect(() => {
    if (!shown) return
    const timer = window.setTimeout(() => setShown(null), BANNER_MS)
    return () => window.clearTimeout(timer)
  }, [shown])

  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown.id}
          data-slot="tuner-banner"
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
          <Gauge aria-hidden className="size-4" />
          <span className="font-semibold">Tuner</span>
          <span>
            la note ratée revient, une octave plus {shown.octave === 'up' ? 'haut' : 'bas'}
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
