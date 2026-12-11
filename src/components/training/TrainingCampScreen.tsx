import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight, GraduationCap, SlidersHorizontal, type LucideIcon } from 'lucide-react'

import { SubScreen } from '@/components/screen'
import {
  BASICS_END,
  basicsDone,
  LESSONS,
  stepCode,
  useBasics,
  usePlayerLevel,
} from '@/game/training'
import { cn } from '@/lib/utils'
import { ease } from '@/theme/motion'

export interface TrainingCampScreenProps {
  onBack: () => void
  onBasics: () => void
  onPractice: () => void
}

/**
 * Training camp : l'aiguillage du bouton d'accueil, entre le Learning basics
 * (le parcours explicatif) et Custom practice (une séance composée à sa guise).
 */
export function TrainingCampScreen({
  onBack,
  onBasics,
  onPractice,
}: TrainingCampScreenProps): ReactNode {
  const progress = useBasics()
  const level = usePlayerLevel()
  const done = basicsDone(progress)
  const started = progress.reached > 0
  return (
    <SubScreen
      slot="training-camp"
      title="Training camp"
      eyebrow="Entraînement"
      onBack={onBack}
      className="flex items-center justify-center"
    >
      <div className="grid w-full max-w-5xl grid-cols-1 gap-4 sm:grid-cols-2 short:grid-cols-2 short:gap-3">
        <Choice
          index={0}
          slot="training-basics"
          icon={GraduationCap}
          eyebrow={level === 'beginner' && !done ? 'Recommandé pour débuter' : 'Parcours guidé'}
          title="Learning basics"
          text="Cinq principes pour apprivoiser le manche, chacun expliqué puis mis en pratique : cordes à vide, tons et demi-tons, octaves, 5e case et repères."
          action={done ? 'Revoir le parcours' : started ? 'Reprendre' : 'Commencer'}
          autoFocus
          onClick={onBasics}
        >
          <BasicsMeter reached={progress.reached} />
        </Choice>
        <Choice
          index={1}
          slot="training-practice"
          icon={SlidersHorizontal}
          eyebrow="Séance sur mesure"
          title="Custom practice"
          text="Compose ta séance avant de la lancer : temps de réaction, longueur, vies, notes privilégiées, naturelles ou altérées, cordes et cases."
          action="Paramétrer"
          onClick={onPractice}
        >
          <ul className="flex flex-wrap gap-1.5" aria-hidden>
            {['Réaction', 'Notes', 'Cordes', 'Cases'].map((tag) => (
              <li
                key={tag}
                className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground"
              >
                {tag}
              </li>
            ))}
          </ul>
        </Choice>
      </div>
    </SubScreen>
  )
}

/** Avancée du parcours : un trait par étape, l'étape atteinte en tête. */
function BasicsMeter({ reached }: { reached: number }) {
  const label =
    reached >= BASICS_END
      ? 'Parcours achevé'
      : reached === 0
        ? `${LESSONS.length} principes, ${LESSONS.length} parties`
        : `Étape ${stepCode(reached)}`
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: BASICS_END }, (_, i) => (
          <span
            key={i}
            className={cn(
              'h-1 flex-1 rounded-full',
              i < reached ? 'bg-foreground/75' : i === reached ? 'bg-marker' : 'bg-hud-track',
            )}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">{label}</p>
    </div>
  )
}

/** Une moitié de l'aiguillage : une grande carte cliquable. */
function Choice({
  index,
  slot,
  icon: Icon,
  eyebrow,
  title,
  text,
  action,
  autoFocus,
  onClick,
  children,
}: {
  index: number
  slot: string
  icon: LucideIcon
  eyebrow: string
  title: string
  text: string
  action: string
  autoFocus?: boolean
  onClick: () => void
  children?: ReactNode
}) {
  const reduceMotion = useReducedMotion() ?? false
  return (
    <motion.button
      type="button"
      data-slot={slot}
      autoFocus={autoFocus}
      onClick={onClick}
      className="group relative flex min-h-72 flex-col gap-4 overflow-hidden rounded-2xl border border-border bg-card/60 p-6 text-left transition-[border-color,background-color,box-shadow] duration-300 outline-none hover:border-foreground/40 hover:bg-card focus-visible:border-marker focus-visible:shadow-[0_0_0_3px_color-mix(in_oklab,var(--marker)_30%,transparent)] short:min-h-0 short:gap-2.5 short:p-4"
      initial={{ opacity: 0, y: reduceMotion ? 0 : 14 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { delay: 0.05 + index * 0.1, duration: 0.5, ease: ease.outQuart },
      }}
      whileHover={reduceMotion ? undefined : { y: -3 }}
    >
      {/* Le pictogramme, en grand filigrane dans le coin. */}
      <Icon
        aria-hidden
        className="pointer-events-none absolute -right-6 -bottom-8 size-48 text-foreground/[0.04] transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-6 short:size-32"
        strokeWidth={1.25}
      />
      <span className="flex size-11 items-center justify-center rounded-xl border border-border bg-background text-foreground short:size-9">
        <Icon aria-hidden className="size-5" />
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-xs font-medium tracking-[0.16em] text-muted-foreground uppercase">
          {eyebrow}
        </span>
        <span className="text-2xl font-bold tracking-tight short:text-xl">{title}</span>
      </span>
      <span className="max-w-md text-sm leading-relaxed text-muted-foreground short:text-xs short:leading-snug">
        {text}
      </span>
      <span className="mt-auto flex flex-col gap-4 short:gap-2.5">
        {children}
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
          {action}
          <ArrowRight
            aria-hidden
            className="size-4 transition-transform duration-300 group-hover:translate-x-1"
          />
        </span>
      </span>
    </motion.button>
  )
}
