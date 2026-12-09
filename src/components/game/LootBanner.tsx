import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

import { consumableLook } from '@/components/inventory/looks'
import { ITEM_RULES } from '@/game/config'
import type { GuessResult } from '@/game/engine/types'
import { itemInfo, type ConsumableId } from '@/game/items/catalog'
import { cn } from '@/lib/utils'
import { duration, ease, spring } from '@/theme/motion'

/** Durée de l'annonce (ms). */
const BANNER_MS = 2200

/** Ce que le consommable change, dès maintenant et jusqu'à la fin de la partie. */
const EFFECTS: Record<ConsumableId, string> = {
  lamps: `score ×${ITEM_RULES.lamps.scoreMultiplier} jusqu’à la fin`,
  partition: 'tes notes fragiles valent double',
  pick: 'il te relèvera si tu échoues',
  strings: 'les notes se nomment en cas de danger',
  beer: 'les triades surgissent plus souvent',
  echo: 'le combo encaisse une erreur',
}

/** Contre le boss, ce qui change selon ses règles (voir `ITEM_RULES`). */
const BOSS_EFFECTS: Record<ConsumableId, string> = {
  ...EFFECTS,
  pick: 'il te relèvera au K.O.',
  beer: 'les notes bonus surgissent plus souvent',
  echo: 'le combo encaisse un échec',
}

export interface LootBannerProps {
  /** Dernière tentative : l'annonce paraît quand elle a remporté un consommable. */
  result: GuessResult | null
  /** Combat contre le boss : l'annonce dit l'effet selon ses règles. */
  boss?: boolean
  className?: string
}

/**
 * Annonce du butin, en haut de la scène : le consommable que portait la note
 * trouvée agit aussitôt, et l'annonce dit ce qu'il change. Brève, sans capter
 * les clics.
 */
export function LootBanner({ result, boss = false, className }: LootBannerProps): ReactNode {
  const reduceMotion = useReducedMotion()
  const looted = result?.loot ? result : null
  const [shown, setShown] = useState<GuessResult | null>(null)
  const [tracked, setTracked] = useState<GuessResult | null>(null)
  if (looted !== tracked) {
    setTracked(looted)
    if (looted) setShown(looted)
  }

  useEffect(() => {
    if (!shown) return
    const timer = window.setTimeout(() => setShown(null), BANNER_MS)
    return () => window.clearTimeout(timer)
  }, [shown])

  const look = shown?.loot ? consumableLook(shown.loot) : null
  const Icon = look?.icon
  return (
    <AnimatePresence>
      {shown?.loot && look && Icon && (
        <motion.div
          key={shown.id}
          data-slot="loot-banner"
          role="status"
          className={cn(
            'flex items-center gap-2 rounded-full py-1.5 pr-4 pl-3 text-sm whitespace-nowrap shadow-lg short:py-1 short:text-xs',
            look.tone,
            className,
          )}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.85 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, transition: { duration: duration.base, ease: ease.inQuad } }}
          transition={reduceMotion ? { duration: duration.fast } : spring.bouncy}
        >
          <Icon aria-hidden className="size-4" />
          <span className="font-semibold">{itemInfo(shown.loot).name}</span>
          <span>{(boss ? BOSS_EFFECTS : EFFECTS)[shown.loot]}</span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
