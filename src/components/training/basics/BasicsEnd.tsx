import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Check, House, RotateCcw, SlidersHorizontal, Trophy } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { LESSONS } from '@/game/training'
import { ease } from '@/theme/motion'

export interface BasicsEndProps {
  onHome: () => void
  /** Custom practice : la séance à composer soi-même. */
  onPractice: () => void
  /** Reprendre le parcours depuis son premier principe. */
  onRestart: () => void
}

/**
 * Fin du Learning basics : le joueur est félicité d'avoir parcouru l'essentiel
 * des notions de base, et invité à y revenir quand il le souhaite.
 */
export function BasicsEnd({ onHome, onPractice, onRestart }: BasicsEndProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  const rise = (delay: number) => ({
    initial: { opacity: 0, y: reduceMotion ? 0 : 10 },
    animate: { opacity: 1, y: 0, transition: { delay, duration: 0.55, ease: ease.outQuart } },
  })
  return (
    <div data-slot="basics-end" className="flex h-full flex-col overflow-y-auto bg-black">
      <div className="m-auto flex w-full max-w-2xl flex-col items-center gap-6 px-6 py-8 text-center short:gap-3 short:py-4">
        <motion.span
          aria-hidden
          className="flex size-16 items-center justify-center rounded-full bg-rating-star text-background shadow-[0_0_48px_color-mix(in_oklab,var(--rating-star)_55%,transparent)] short:size-11"
          initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.6, rotate: reduceMotion ? 0 : -12 }}
          animate={{
            opacity: 1,
            scale: 1,
            rotate: 0,
            transition: { duration: 0.6, ease: ease.outBack },
          }}
        >
          <Trophy className="size-8 short:size-5" />
        </motion.span>
        <motion.header className="flex flex-col items-center gap-2 short:gap-1" {...rise(0.15)}>
          <p className="text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">
            Learning basics · parcours achevé
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl short:text-xl">
            Bravo, les bases sont posées&nbsp;!
          </h1>
        </motion.header>
        <motion.p
          className="max-w-xl text-base leading-relaxed text-pretty text-muted-foreground short:text-sm short:leading-snug"
          {...rise(0.3)}
        >
          Tu as parcouru la plupart des concepts de base du manche. Ce parcours reste ouvert :
          reviens-y à tout moment depuis le bouton{' '}
          <strong className="text-foreground">Training camp</strong> de l’accueil, et rouvre
          n’importe quelle étape d’un clic sur le fil d’Ariane, en haut de l’écran.
        </motion.p>
        <motion.ul
          className="flex flex-wrap justify-center gap-2"
          aria-label="Principes parcourus"
          {...rise(0.42)}
        >
          {LESSONS.map((lesson) => (
            <li
              key={lesson.id}
              className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm"
            >
              <Check aria-hidden className="size-3.5 text-triad" strokeWidth={3} />
              {lesson.short}
            </li>
          ))}
        </motion.ul>
        <motion.div className="flex flex-wrap items-center justify-center gap-2" {...rise(0.55)}>
          <Button size="lg" autoFocus onClick={onHome}>
            <House aria-hidden />
            Retour à l’accueil
          </Button>
          <Button size="lg" variant="outline" onClick={onPractice}>
            <SlidersHorizontal aria-hidden />
            Custom practice
          </Button>
          <Button size="lg" variant="ghost" onClick={onRestart}>
            <RotateCcw aria-hidden />
            Reprendre au début
          </Button>
        </motion.div>
      </div>
    </div>
  )
}
