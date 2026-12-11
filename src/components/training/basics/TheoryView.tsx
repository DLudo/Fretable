import { useEffect, useRef, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { LESSONS, type Lesson } from '@/game/training'
import { ease } from '@/theme/motion'
import { TheoryBody } from './theory'

export interface TheoryViewProps {
  lesson: Lesson
  /** « Passer à la pratique » : la partie du principe. */
  onNext: () => void
}

/**
 * Vue d'explication d'un principe, sur fond noir : son titre, un texte court
 * et le manche qui l'illustre, puis l'accès à la partie qui le met en pratique.
 */
export function TheoryView({ lesson, onNext }: TheoryViewProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  // Focus sur « Passer à la pratique », sans faire défiler l'explication
  // jusqu'en bas sur les écrans bas.
  const nextRef = useRef<HTMLButtonElement>(null)
  useEffect(() => nextRef.current?.focus({ preventScroll: true }), [])
  const rise = (delay: number) => ({
    initial: { opacity: 0, y: reduceMotion ? 0 : 10 },
    animate: { opacity: 1, y: 0, transition: { delay, duration: 0.55, ease: ease.outQuart } },
  })
  return (
    <div data-slot="basics-theory" className="flex h-full flex-col overflow-y-auto bg-black">
      <div className="m-auto flex w-full max-w-6xl flex-col items-center gap-6 px-6 py-8 text-center short:gap-2.5 short:py-3">
        <motion.header className="flex flex-col items-center gap-2 short:gap-0.5" {...rise(0.05)}>
          <p className="text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">
            Principe {lesson.number} sur {LESSONS.length}
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl short:text-xl">
            {lesson.title}
          </h1>
        </motion.header>
        <motion.div
          className="flex w-full flex-col items-center gap-5 short:gap-2.5"
          {...rise(0.2)}
        >
          <TheoryBody lesson={lesson.id} />
        </motion.div>
        <motion.div {...rise(0.4)}>
          <Button ref={nextRef} size="lg" data-slot="basics-practice" onClick={onNext}>
            Passer à la pratique
            <ArrowRight aria-hidden />
          </Button>
        </motion.div>
      </div>
    </div>
  )
}
