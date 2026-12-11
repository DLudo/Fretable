import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight, Flame, Sprout, type LucideIcon } from 'lucide-react'

import type { PlayerLevel } from '@/game/training'
import { ease } from '@/theme/motion'

export interface LevelChoiceProps {
  /** Débutant : le Learning basics ; intermédiaire : l'accueil. */
  onChoose: (level: PlayerLevel) => void
}

const CHOICES: readonly {
  level: PlayerLevel
  icon: LucideIcon
  title: string
  text: string
  next: string
}[] = [
  {
    level: 'beginner',
    icon: Sprout,
    title: 'Débutant',
    text: 'Je découvre le manche : explique-moi les bases, pas à pas.',
    next: 'Training camp · Learning basics',
  },
  {
    level: 'intermediate',
    icon: Flame,
    title: 'Intermédiaire',
    text: 'Je connais déjà mes notes : je veux jouer.',
    next: 'Accueil',
  },
]

/**
 * Fin du prologue : une modale invite le joueur à dire son niveau. Débutant,
 * il part au Learning basics du Training camp ; intermédiaire, à l'accueil.
 */
export function LevelChoice({ onChoose }: LevelChoiceProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  return (
    <div className="absolute inset-0 flex overflow-y-auto p-4">
      <motion.div
        role="dialog"
        aria-modal
        aria-labelledby="level-choice-title"
        aria-describedby="level-choice-description"
        data-slot="level-choice"
        className="m-auto flex w-full max-w-2xl flex-col items-center gap-6 rounded-2xl border border-border bg-card px-6 py-7 text-center shadow-lg short:gap-3 short:py-4"
        initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.94, y: reduceMotion ? 0 : 8 }}
        animate={{
          opacity: 1,
          scale: 1,
          y: 0,
          transition: { delay: 0.15, duration: 0.45, ease: ease.outQuart },
        }}
      >
        <header className="flex flex-col items-center gap-2 short:gap-1">
          <p className="text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">
            Initiation
          </p>
          <h1
            id="level-choice-title"
            className="text-3xl font-bold tracking-tight text-balance short:text-xl"
          >
            Quel est ton niveau&nbsp;?
          </h1>
          <p id="level-choice-description" className="max-w-md text-sm text-muted-foreground">
            Dis-nous où tu en es : le jeu t’emmène là où tu progresseras le mieux.
          </p>
        </header>
        <div className="grid w-full grid-cols-2 gap-3">
          {CHOICES.map(({ level, icon: Icon, title, text, next }, i) => (
            <button
              key={level}
              type="button"
              data-slot="level-choice-option"
              data-level={level}
              autoFocus={i === 0}
              onClick={() => onChoose(level)}
              className="group flex flex-col items-start gap-3 rounded-xl border border-border bg-background/60 p-5 text-left transition-[border-color,background-color,box-shadow] duration-300 outline-none hover:border-foreground/45 hover:bg-background focus-visible:border-marker focus-visible:shadow-[0_0_0_3px_color-mix(in_oklab,var(--marker)_30%,transparent)] short:gap-1.5 short:p-3"
            >
              <span className="flex size-10 items-center justify-center rounded-lg border border-border text-foreground short:size-8">
                <Icon aria-hidden className="size-5 short:size-4" />
              </span>
              <span className="text-xl font-bold tracking-tight short:text-base">{title}</span>
              <span className="text-sm leading-snug text-muted-foreground short:text-xs">
                {text}
              </span>
              <span className="mt-auto inline-flex items-center gap-1 pt-1 text-xs font-semibold text-foreground/85">
                {next}
                <ArrowRight
                  aria-hidden
                  className="size-3.5 transition-transform duration-300 group-hover:translate-x-0.5"
                />
              </span>
            </button>
          ))}
        </div>
      </motion.div>
    </div>
  )
}
