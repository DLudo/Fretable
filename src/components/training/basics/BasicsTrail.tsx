import type { ReactNode } from 'react'
import { ArrowLeft, Check, Flag } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { BASICS_END, basicsStep, LESSONS, stepCode } from '@/game/training'
import { cn } from '@/lib/utils'

export interface BasicsTrailProps {
  /** Étape affichée. */
  step: number
  /** Étape la plus lointaine atteinte : toutes celles d'avant (et elle) sont ouvertes. */
  reached: number
  onStep: (step: number) => void
  /** Retour au Training camp. */
  onBack: () => void
}

const STEP_LABEL = { theory: 'Principe', drill: 'Partie', end: 'Fin' } as const

/** Libellé complet d'une étape, pour les lecteurs d'écran et l'infobulle. */
function stepTitle(step: number): string {
  const current = basicsStep(step)
  if (current.kind === 'end') return 'Fin du parcours'
  return `${stepCode(step)} · ${STEP_LABEL[current.kind]} : ${
    current.kind === 'theory' ? current.lesson.title : current.lesson.drill.title
  }`
}

/**
 * Barre du haut du Learning basics : le retour au Training camp, puis le fil
 * d'Ariane du parcours, cinq principes de deux étapes chacun (explication,
 * partie) et la fin. Chaque étape atteinte se rouvre d'un clic.
 */
export function BasicsTrail({ step, reached, onStep, onBack }: BasicsTrailProps): ReactNode {
  const current = basicsStep(step)
  return (
    <header
      data-slot="basics-trail"
      className="flex shrink-0 items-center gap-2 border-b border-border bg-background px-2 py-2 sm:gap-4 sm:px-4 short:py-1"
    >
      <Button variant="ghost" size="sm" onClick={onBack} className="text-muted-foreground">
        <ArrowLeft aria-hidden />
        <span className="max-md:sr-only">Training camp</span>
      </Button>
      <div className="flex flex-col max-xl:hidden">
        <span className="text-[11px] leading-tight text-muted-foreground">Training camp</span>
        <span className="text-base leading-tight font-semibold">Learning basics</span>
      </div>
      <nav aria-label="Fil d’Ariane du Learning basics" className="min-w-0 flex-1">
        <ol className="flex items-end gap-1.5 sm:gap-2.5">
          {LESSONS.map((lesson, i) => {
            const theory = i * 2
            const steps = [theory, theory + 1]
            const open = theory <= reached
            const here = steps.includes(step)
            // Principe franchi : sa partie est derrière l'étape la plus lointaine.
            const done = theory + 1 < reached
            return (
              <li key={lesson.id} className="flex min-w-0 flex-1 flex-col gap-1">
                <button
                  type="button"
                  disabled={!open}
                  onClick={() => onStep(theory)}
                  title={open ? stepTitle(theory) : 'Étape à venir'}
                  className={cn(
                    'flex min-w-0 items-center gap-1.5 rounded-sm text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-default',
                    here
                      ? 'font-semibold text-foreground'
                      : open
                        ? 'text-muted-foreground hover:text-foreground'
                        : 'text-muted-foreground/50',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'flex size-[18px] shrink-0 items-center justify-center rounded-full border text-[10px] font-bold tabular-nums',
                      done
                        ? 'border-transparent bg-foreground text-background'
                        : here
                          ? 'border-marker text-foreground shadow-[0_0_8px_color-mix(in_oklab,var(--marker)_45%,transparent)]'
                          : 'border-border',
                    )}
                  >
                    {done ? <Check className="size-2.5" strokeWidth={3.5} /> : lesson.number}
                  </span>
                  <span className="truncate max-lg:sr-only">{lesson.short}</span>
                </button>
                <div className="flex gap-1">
                  {steps.map((index) => (
                    <Segment
                      key={index}
                      index={index}
                      step={step}
                      reached={reached}
                      onStep={onStep}
                    />
                  ))}
                </div>
              </li>
            )
          })}
          <li className="flex flex-col items-center gap-1">
            <button
              type="button"
              disabled={reached < BASICS_END}
              onClick={() => onStep(BASICS_END)}
              aria-current={step === BASICS_END ? 'step' : undefined}
              title={reached < BASICS_END ? 'Fin du parcours, à venir' : 'Fin du parcours'}
              className={cn(
                'flex size-[26px] items-center justify-center rounded-full border outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-default',
                step === BASICS_END
                  ? 'border-marker bg-marker text-background'
                  : reached >= BASICS_END
                    ? 'border-foreground/60 text-foreground hover:bg-accent'
                    : 'border-border text-muted-foreground/50',
              )}
            >
              <Flag aria-hidden className="size-3.5" />
              <span className="sr-only">Fin du parcours</span>
            </button>
          </li>
        </ol>
      </nav>
      <p
        data-slot="basics-step"
        className="shrink-0 text-right text-xs leading-tight text-muted-foreground max-sm:hidden"
      >
        <span className="font-semibold text-foreground tabular-nums">{stepCode(step)}</span>
        <br />
        {STEP_LABEL[current.kind]}
      </p>
    </header>
  )
}

/** Une étape du fil : un trait, plein une fois franchie, lumineux quand on y est. */
function Segment({
  index,
  step,
  reached,
  onStep,
}: {
  index: number
  step: number
  reached: number
  onStep: (step: number) => void
}) {
  const open = index <= reached
  const here = index === step
  const passed = index < reached
  return (
    <button
      type="button"
      data-slot="basics-segment"
      data-state={here ? 'current' : passed ? 'done' : open ? 'open' : 'locked'}
      disabled={!open}
      aria-current={here ? 'step' : undefined}
      aria-label={open ? stepTitle(index) : `${stepCode(index)} · étape à venir`}
      title={open ? stepTitle(index) : undefined}
      onClick={() => onStep(index)}
      className="group flex-1 rounded-sm py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-default"
    >
      <span
        className={cn(
          'block h-1.5 rounded-full transition-colors duration-300',
          here
            ? 'bg-marker shadow-[0_0_10px_color-mix(in_oklab,var(--marker)_55%,transparent)]'
            : passed
              ? 'bg-foreground/70 group-hover:bg-foreground'
              : open
                ? 'bg-foreground/35 group-hover:bg-foreground/60'
                : 'bg-hud-track',
        )}
      />
    </button>
  )
}
