import type { ReactNode } from 'react'
import { Skull, Star } from 'lucide-react'

import { CHALLENGE_GRADES, MAX_CHALLENGE_LEVEL, type ChallengeGrade } from '@/game/challenges'
import { MAX_STARS } from '@/game/progress'
import { cn } from '@/lib/utils'
import { gradeStyle } from './looks'

/**
 * Pastille d'une difficulté, à sa couleur (« Expert+ » au violet des boss).
 * Posée hors d'un parent qui fixe `--grade`, elle fixe la sienne.
 */
export function GradeBadge({
  grade,
  size = 'sm',
  className,
}: {
  grade: ChallengeGrade
  size?: 'sm' | 'lg'
  className?: string
}): ReactNode {
  return (
    <span
      data-slot="challenge-grade"
      data-grade={grade}
      style={gradeStyle(grade)}
      className={cn(
        'inline-flex shrink-0 items-center rounded-md border border-(--grade)/60 bg-(--grade)/15 font-semibold tracking-wide whitespace-nowrap text-(--grade) uppercase',
        size === 'sm' ? 'px-1.5 py-0.5 text-[10px] leading-none' : 'px-2 py-1 text-xs leading-none',
        className,
      )}
    >
      {CHALLENGE_GRADES[grade].label}
    </span>
  )
}

/**
 * Intensité d'un challenge : une jauge de `MAX_CHALLENGE_LEVEL` crans, garnie
 * à la couleur de sa difficulté (le parent fixe `--grade`).
 */
export function LevelMeter({
  level,
  className,
  segmentClassName,
}: {
  level: number
  className?: string
  segmentClassName?: string
}): ReactNode {
  return (
    <span
      data-slot="challenge-level"
      role="img"
      aria-label={`Intensité ${level} sur ${MAX_CHALLENGE_LEVEL}`}
      className={cn('flex items-center gap-0.5', className)}
    >
      {Array.from({ length: MAX_CHALLENGE_LEVEL }, (_, i) => (
        <span
          key={i}
          className={cn(
            'h-2.5 w-1 rounded-[1px]',
            i < level ? 'bg-(--grade)' : 'bg-muted-foreground/20',
            segmentClassName,
          )}
        />
      ))}
    </span>
  )
}

/** Étoiles du meilleur résultat, sur trois. */
export function RecordStars({
  stars,
  className,
}: {
  stars: number
  className?: string
}): ReactNode {
  return (
    <span
      role="img"
      aria-label={`${stars} ${stars > 1 ? 'étoiles' : 'étoile'} sur ${MAX_STARS}`}
      className={cn('inline-flex gap-0.5', className)}
    >
      {Array.from({ length: MAX_STARS }, (_, i) => (
        <Star
          key={i}
          aria-hidden
          className={cn(
            'size-3.5',
            i < stars
              ? 'fill-rating-star text-rating-star'
              : 'fill-rating-star-empty text-rating-star-empty',
          )}
        />
      ))}
    </span>
  )
}

/**
 * Emblème d'un challenge, comme la pochette d'un morceau : une tête de mort
 * dans un halo à la couleur de sa difficulté (le parent fixe `--grade`).
 */
export function ChallengeCover({
  className,
  iconClassName,
}: {
  className?: string
  iconClassName?: string
}): ReactNode {
  return (
    <span
      aria-hidden
      data-slot="challenge-cover"
      className={cn(
        'relative grid shrink-0 place-items-center overflow-hidden rounded-lg border border-(--grade)/50 bg-background',
        className,
      )}
    >
      <span className="absolute inset-0 bg-[radial-gradient(circle_at_35%_30%,color-mix(in_oklab,var(--grade)_55%,transparent),transparent_72%)]" />
      <span className="absolute inset-0 bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--grade)_14%,transparent)_0_2px,transparent_2px_7px)]" />
      <Skull
        className={cn('relative size-1/2 text-foreground drop-shadow', iconClassName)}
        strokeWidth={1.6}
      />
    </span>
  )
}
