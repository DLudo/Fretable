import type { ReactNode } from 'react'

import { NOTATION } from '@/game/config'
import { noteName, toPitchClass, type PitchClass } from '@/game/music/notes'
import { cn } from '@/lib/utils'

export interface FormulaStripProps {
  /** Notes de la gamme, dans l'ordre : l'écart entre deux voisines s'inscrit entre elles. */
  notes: readonly { pc: PitchClass }[]
  /** La note d'index `i` est-elle nommée ? Sinon, un « ? » (par défaut : toutes nommées). */
  revealed?: (index: number) => boolean
  /** Note à trouver : cerclée. */
  current?: number | null
  /** Note d'appui de la note à trouver : son écart avec elle s'éclaire. */
  anchor?: number | null
  className?: string
}

/** Écart entre deux notes voisines (demi-tons, en montant). */
const gapOf = (a: PitchClass, b: PitchClass) => toPitchClass(b - a)

/**
 * La formule des intervalles, en ligne : chaque note, et entre deux voisines
 * leur écart, un ton ou un demi-ton (ambré : les deux notes se touchent).
 */
export function FormulaStrip({
  notes,
  revealed = () => true,
  current = null,
  anchor = null,
  className,
}: FormulaStripProps): ReactNode {
  return (
    <ol
      data-slot="formula-strip"
      aria-label="Formule des intervalles"
      className={cn('flex flex-wrap items-center justify-center gap-y-2', className)}
    >
      {notes.map((note, i) => {
        const named = revealed(i)
        const next = notes[i + 1]
        const gap = next ? gapOf(note.pc, next.pc) : null
        const lit =
          current !== null &&
          anchor !== null &&
          Math.min(current, anchor) === i &&
          Math.abs(current - anchor) === 1
        return (
          <li key={i} className="flex items-center">
            <span
              data-slot="formula-note"
              data-state={i === current ? 'current' : i === anchor ? 'anchor' : undefined}
              className={cn(
                'flex h-8 min-w-11 items-center justify-center rounded-md border px-2 text-sm font-semibold tabular-nums transition-colors duration-300 short:h-6 short:min-w-9 short:text-xs',
                i === current
                  ? 'border-marker bg-marker/10 text-foreground shadow-[0_0_12px_color-mix(in_oklab,var(--marker)_35%,transparent)]'
                  : i === anchor
                    ? 'border-foreground/60 text-foreground'
                    : named
                      ? 'border-border text-foreground/85'
                      : 'border-dashed border-border text-muted-foreground',
              )}
            >
              {named ? noteName(note.pc, NOTATION) : '?'}
            </span>
            {gap !== null && (
              <span
                aria-label={gap === 1 ? 'demi-ton' : 'ton'}
                className={cn(
                  'flex w-12 flex-col items-center text-[11px] leading-none font-semibold transition-opacity duration-300 short:w-9 short:text-[10px]',
                  gap === 1 ? 'text-assist' : 'text-muted-foreground',
                  current !== null && !lit && 'opacity-45',
                )}
              >
                <span>{gap === 1 ? '½ ton' : '1 ton'}</span>
                <span
                  aria-hidden
                  className={cn(
                    'mt-1 h-px w-8 rounded-full short:w-6',
                    gap === 1 ? 'bg-assist' : 'bg-muted-foreground/60',
                    lit && 'h-0.5',
                  )}
                />
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
