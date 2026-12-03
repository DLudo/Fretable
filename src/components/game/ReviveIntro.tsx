import { useMemo, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react'

import { seededRandom } from '@/lib/random'
import { cn } from '@/lib/utils'
import { duration, ease } from '@/theme/motion'

/** Ce que le médiator neuf vient de rendre : temps, vies, ou part de la vie (boss). */
export interface RevivalNotice {
  id: number
  bonusMs?: number
  lives?: number
  /** Contre le boss : part de la vie maximale rendue (0,5 : la moitié). */
  lifeShare?: number
}

const EXIT: Transition = { duration: duration.fast, ease: ease.inQuad }
/** Le titre se relève : montée souple, sans rebond brutal. */
const RISE: Transition = { type: 'spring', stiffness: 260, damping: 20, mass: 0.8 }
/**
 * Peu de plumes, animées sur `transform` et `opacity` seulement : l'effet reste
 * léger pour le navigateur, sans flou ni filtre.
 */
const FEATHER_COUNT = 12
/** Durée de vol d'une plume (s) : elles tombent encore quand l'annonce s'achève. */
const FLIGHT = 1.7

interface Feather {
  /** Point d'envol autour du titre, en % de sa boîte. */
  left: number
  top: number
  /** Envol vers le haut et l'extérieur, puis chute en se balançant (px). */
  x: number[]
  y: number[]
  rotate: number[]
  size: number
  delay: number
}

/**
 * Volée de plumes, tirée une fois par résurrection : chacune jaillit d'un bord
 * du titre, s'élève un instant, puis redescend en se balançant comme une vraie
 * plume, de plus en plus lentement.
 */
function makeFeathers(seed: number): Feather[] {
  const random = seededRandom(seed)
  return Array.from({ length: FEATHER_COUNT }, (_, i) => {
    const side = i % 2 === 0 ? -1 : 1
    const spread = 60 + random() * 130
    const rise = 50 + random() * 70
    const sway = 14 + random() * 16
    const fall = 30 + random() * 60
    const tilt = side * (20 + random() * 40)
    return {
      left: 50 + side * (20 + random() * 30),
      top: 30 + random() * 40,
      x: [0, side * spread, side * spread - sway, side * spread + sway, side * spread],
      y: [0, -rise, -rise + fall * 0.35, -rise + fall * 0.7, -rise + fall],
      rotate: [0, tilt, tilt - side * 35, tilt + side * 25, tilt],
      size: 30 + random() * 22,
      delay: random() * 0.15,
    }
  })
}

/** Plume stylisée : vexille en amande, rachis fin, une encoche sur le bord. */
function FeatherShape({ size }: { size: number }): ReactNode {
  return (
    <svg
      viewBox="0 0 24 48"
      width={size * 0.5}
      height={size}
      className="block drop-shadow-[0_0_6px_var(--revive-glow)]"
    >
      <path
        d="M12 1C19 9 20.5 24 15 36l-1.2 3.2L16 38l-3 5.5L12 47l-1-3.5C5 32 3.5 13 12 1Z"
        className="fill-revive-feather"
      />
      <path
        d="M12 5v42"
        className="stroke-revive-ink/35"
        strokeWidth={1}
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
}

export interface ReviveIntroProps {
  /** Résurrection en cours d'annonce ; `null` : rien à annoncer. */
  revival: RevivalNotice | null
  className?: string
}

/**
 * Annonce du médiator neuf, partie en pause : « Médiator neuf » en petit,
 * « Résurrection » en grand, puis ce qui est rendu (temps, vies, vie du boss).
 * Le titre se relève dans une colonne de lumière, une onde s'élargit et une
 * volée de plumes s'envole avant de retomber doucement. L'annonce dure le temps
 * de la pause qui la porte (`ITEM_RULES.pick.introMs`) et ne capte aucun clic.
 */
export function ReviveIntro({ revival, className }: ReviveIntroProps): ReactNode {
  const reduceMotion = useReducedMotion()
  const id = revival?.id ?? null
  const feathers = useMemo(() => (id === null ? [] : makeFeathers(id)), [id])
  const seconds = Math.round((revival?.bonusMs ?? 0) / 1000)
  const lives = revival?.lives ?? 0
  const lifeShare = revival?.lifeShare ?? 0
  const gains = [
    seconds > 0 && `+${seconds} s`,
    lives > 0 && `+${lives} ${lives > 1 ? 'vies' : 'vie'}`,
    lifeShare > 0 && `vie à ${Math.round(lifeShare * 100)} %`,
  ].filter((gain): gain is string => typeof gain === 'string')

  return (
    <div
      data-slot="revive-intro"
      className={cn(
        'pointer-events-none absolute inset-0 z-30 grid place-items-center overflow-hidden',
        className,
      )}
    >
      <p role="status" className="sr-only">
        {revival
          ? `Médiator neuf : résurrection${gains.length ? `, ${gains.join(', ')}` : ''}`
          : ''}
      </p>
      <AnimatePresence>
        {revival && (
          <motion.div
            key={revival.id}
            aria-hidden
            data-slot="revive-intro-scrim"
            className="absolute inset-0 grid place-items-center bg-background/55"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: duration.fast } }}
            exit={{ opacity: 0, transition: EXIT }}
          >
            {!reduceMotion && (
              <motion.div
                data-slot="revive-intro-beam"
                className="absolute inset-y-0 left-1/2 w-[min(70%,26rem)] -translate-x-1/2 origin-top bg-[linear-gradient(to_bottom,var(--revive-glow),transparent_85%)] [mask-image:linear-gradient(to_right,transparent,black_35%,black_65%,transparent)]"
                initial={{ opacity: 0, scaleY: 0 }}
                animate={{ opacity: [0, 0.9, 0.55], scaleY: 1 }}
                transition={{ duration: 0.6, ease: ease.outExpo }}
              />
            )}
            <motion.div
              data-slot="revive-intro-card"
              className="relative"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 48, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                reduceMotion
                  ? { opacity: 0, transition: EXIT }
                  : { opacity: 0, y: -24, transition: EXIT }
              }
              transition={reduceMotion ? { duration: duration.fast } : RISE}
            >
              <motion.span
                className="absolute -inset-x-16 -inset-y-12 rounded-full bg-[radial-gradient(closest-side,var(--revive-glow),transparent)]"
                initial={{ opacity: 0 }}
                animate={{ opacity: reduceMotion ? 0.6 : [0, 1, 0.7] }}
                transition={{ duration: 0.7, delay: reduceMotion ? 0 : 0.15 }}
              />
              {!reduceMotion && (
                <motion.span
                  data-slot="revive-intro-ring"
                  className="absolute inset-0 rounded-2xl border-2 border-revive"
                  initial={{ opacity: 0, scale: 1 }}
                  animate={{ opacity: [0, 0.8, 0], scale: 1.4 }}
                  transition={{
                    duration: 0.7,
                    ease: ease.outExpo,
                    delay: 0.2,
                    opacity: { duration: 0.7, times: [0, 0.15, 1], ease: 'linear', delay: 0.2 },
                  }}
                />
              )}
              {!reduceMotion &&
                feathers.map((feather, i) => (
                  <motion.span
                    key={i}
                    data-slot="revive-intro-feather"
                    className="absolute z-10 -translate-1/2"
                    style={{ left: `${feather.left}%`, top: `${feather.top}%` }}
                    initial={{ x: 0, y: 0, rotate: 0, opacity: 0 }}
                    animate={{
                      x: feather.x,
                      y: feather.y,
                      rotate: feather.rotate,
                      opacity: [0, 1, 1, 0.8, 0],
                    }}
                    transition={{
                      duration: FLIGHT,
                      delay: 0.18 + feather.delay,
                      // Envol vif, puis chute ralentie : les plumes planent.
                      times: [0, 0.18, 0.45, 0.72, 1],
                      ease: ['easeOut', 'easeInOut', 'easeInOut', 'easeIn'],
                    }}
                  >
                    <FeatherShape size={feather.size} />
                  </motion.span>
                ))}
              <div className="relative overflow-hidden rounded-2xl bg-revive px-[clamp(1.5rem,5vw,3rem)] py-[clamp(0.75rem,2.4vw,1.35rem)] text-center text-revive-ink shadow-[0_0_48px_6px_var(--revive-glow),0_14px_40px_-10px_color-mix(in_oklab,var(--key-border)_90%,transparent)]">
                {!reduceMotion && (
                  <motion.span
                    className="absolute inset-y-0 left-0 w-1/3 bg-linear-to-r from-transparent via-reveal-highlight/70 to-transparent"
                    initial={{ x: '-150%', skewX: -20 }}
                    animate={{ x: '400%', skewX: -20 }}
                    transition={{ duration: 0.6, ease: ease.inOut, delay: 0.3 }}
                  />
                )}
                <span className="relative block text-[clamp(0.7rem,2.4vw,0.95rem)] font-bold tracking-[0.4em] uppercase">
                  Médiator neuf
                </span>
                <span className="relative block text-[clamp(2rem,min(9vw,13vh),4.75rem)] leading-[0.95] font-black tracking-tight whitespace-nowrap uppercase">
                  Résurrection
                </span>
                {gains.length > 0 && (
                  <span
                    data-slot="revive-intro-gains"
                    className="relative mt-1 block text-[clamp(0.8rem,2.6vw,1.05rem)] font-semibold tabular-nums"
                  >
                    {gains.join(' · ')}
                  </span>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
