import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react'

import { formatScore } from '@/components/game/hud'
import { SCALE_RULES } from '@/game/config'
import type { ScaleReward as ScaleRewardState } from '@/game/engine/types'
import { seededRandom } from '@/lib/random'
import { cn } from '@/lib/utils'
import { duration, ease } from '@/theme/motion'

/** Sortie du chiffre (ms) : il s'efface juste avant que la note suivante paraisse. */
const EXIT_MS = 160
const EXIT: Transition = { duration: EXIT_MS / 1000, ease: ease.inQuad }
/** Le chiffre s'abat d'en haut : ressort très raide, un rebond sec. */
const SLAM: Transition = { type: 'spring', stiffness: 820, damping: 24, mass: 0.6 }
/** Instant de l'impact (s) : onde et étincelles partent de là. */
const IMPACT = 0.09
const SPARK_COUNT = 18

interface Spark {
  angle: number
  reach: number
  size: number
  delay: number
  light: boolean
}

/** Éclats tirés une fois par annonce, en couronne autour du chiffre. */
function makeSparks(seed: number): Spark[] {
  const random = seededRandom(seed)
  return Array.from({ length: SPARK_COUNT }, (_, i) => ({
    angle: (i / SPARK_COUNT) * Math.PI * 2 + (random() - 0.5) * 0.4,
    reach: 90 + random() * 110,
    size: 4 + random() * 7,
    delay: random() * 0.06,
    light: i % 3 === 0,
  }))
}

export interface ScaleRewardProps {
  /** Supplément en cours d'annonce (`GameState.scaleReward`), ou `null`. */
  reward: ScaleRewardState | null
  /** Partie suspendue : le chiffre attend la reprise pour s'en aller. */
  suspended?: boolean
  /** Lampes en surchauffe : le montant affiché est multiplié (1 : aucun effet). */
  scoreBoost?: number
  className?: string
}

/**
 * Parcours de gamme sans faute : le montant du supplément s'abat en très gros
 * sur le manche (« +3 500 », coiffé de « Sans faute »), vert acide cerné
 * d'encre, avec une onde et une couronne d'éclats. Fugace, il tient en
 * `SCALE_RULES.rewardMs`, partie en pause, et s'efface juste avant la note
 * suivante. Ne capte pas les clics : le jeu n'attend aucune réponse.
 */
export function ScaleReward({
  reward,
  suspended = false,
  scoreBoost = 1,
  className,
}: ScaleRewardProps): ReactNode {
  const reduceMotion = useReducedMotion()
  // L'annonce se reconnaît à son identité : une reprise, qui recule `at`, ne la rejoue pas.
  const id = reward?.id ?? null
  const at = reward?.at ?? null
  const [leftId, setLeftId] = useState<number | null>(null)

  useEffect(() => {
    if (id === null || at === null || suspended) return
    const delay = at + SCALE_RULES.rewardMs - EXIT_MS - performance.now()
    const timer = window.setTimeout(() => setLeftId(id), Math.max(0, delay))
    return () => window.clearTimeout(timer)
  }, [id, at, suspended])

  const sparks = useMemo(() => (id === null ? [] : makeSparks(id)), [id])
  const amount = reward ? `+${formatScore(reward.bonus * scoreBoost)}` : ''
  const shown = reward !== null && leftId !== reward.id

  return (
    <div
      data-slot="scale-reward"
      className={cn(
        'pointer-events-none absolute inset-0 z-30 grid place-items-center overflow-hidden',
        className,
      )}
    >
      <p role="status" className="sr-only">
        {reward ? `Gamme sans faute : ${amount} points` : ''}
      </p>
      <AnimatePresence>
        {shown && (
          <motion.div
            key={reward.id}
            aria-hidden
            className="relative grid place-items-center"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 2.6, y: -24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: EXIT }
                : { opacity: 0, scale: 0.86, y: -18, transition: EXIT }
            }
            transition={reduceMotion ? { duration: duration.fast } : SLAM}
          >
            {/* Halo qui embrase le manche derrière le chiffre. */}
            <motion.span
              className="absolute -inset-x-24 -inset-y-16 rounded-full bg-[radial-gradient(closest-side,var(--scale-run-glow),transparent)]"
              initial={{ opacity: 0 }}
              animate={{ opacity: reduceMotion ? 0.55 : [0, 1, 0.6] }}
              transition={{ duration: 0.45, delay: reduceMotion ? 0 : IMPACT }}
            />
            {!reduceMotion && (
              <motion.span
                data-slot="scale-reward-shockwave"
                className="absolute inset-0 rounded-full border-[3px] border-scale-run"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: [0, 0.9, 0], scale: 1.7 }}
                transition={{
                  duration: 0.5,
                  ease: ease.outExpo,
                  delay: IMPACT,
                  opacity: { duration: 0.5, times: [0, 0.1, 1], ease: 'linear', delay: IMPACT },
                }}
              />
            )}
            {!reduceMotion &&
              sparks.map((spark, i) => (
                <motion.span
                  key={i}
                  className={cn(
                    'absolute top-1/2 left-1/2 -translate-1/2 rounded-full shadow-[0_0_10px_2px_var(--scale-run-glow)]',
                    spark.light ? 'bg-reveal-highlight' : 'bg-scale-run',
                  )}
                  style={{ width: spark.size, height: spark.size }}
                  initial={{ x: 0, y: 0, opacity: 0, scale: 1 }}
                  animate={{
                    x: Math.cos(spark.angle) * spark.reach,
                    y: Math.sin(spark.angle) * spark.reach * 0.6,
                    opacity: [0, 1, 1, 0],
                    scale: 0.5,
                  }}
                  transition={{
                    duration: 0.7,
                    ease: ease.outExpo,
                    delay: IMPACT + spark.delay,
                    opacity: {
                      duration: 0.7,
                      times: [0, 0.05, 0.55, 1],
                      ease: 'linear',
                      delay: IMPACT + spark.delay,
                    },
                    scale: { duration: 0.7, ease: 'linear', delay: IMPACT + spark.delay },
                  }}
                />
              ))}
            <span className="relative rounded-full bg-scale-run-ink px-3 py-0.5 text-[clamp(0.7rem,2.2vw,0.95rem)] font-bold tracking-[0.35em] text-scale-run uppercase">
              Sans faute
            </span>
            <span
              data-slot="scale-reward-amount"
              className="relative -mt-1 text-[clamp(3.25rem,min(15vw,22vh),8rem)] leading-none font-black tracking-tight whitespace-nowrap text-scale-run tabular-nums [-webkit-text-stroke:0.06em_var(--scale-run-ink)] [paint-order:stroke_fill] drop-shadow-[0_6px_24px_var(--scale-run-glow)]"
            >
              {amount}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
