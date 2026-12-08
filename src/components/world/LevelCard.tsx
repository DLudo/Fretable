import type { ReactNode } from 'react'
import { Lock, Skull, Star, type LucideIcon } from 'lucide-react'

import { MAX_STARS, type ProgressStatus } from '@/game/progress'
import { useTapBurst } from '@/hooks/useTapBurst'
import { cn } from '@/lib/utils'

const STATUS_LABEL: Record<ProgressStatus, string> = {
  complete: 'maîtrisé',
  current: 'en cours',
  locked: 'à débloquer',
}

export interface LevelCardProps {
  status: ProgressStatus
  /** Grand intitulé de la carte (note de la corde, rang de la position, numéro de partie). */
  heading: ReactNode
  /** Précision sous l'intitulé (« corde 6 », « cases 1 à 5 »). */
  caption?: string
  /** Étoiles du niveau maîtrisé (ou de la partie gagnée) ; rien sinon. */
  stars?: number | null
  /** Étoiles de chaque partie du niveau (0 : pas encore gagnée), en barre sous la carte. */
  games?: readonly number[]
  /** Nom complet, pour les lecteurs d'écran (« Corde de La »). */
  name: string
  /** Gardien (voir `GUARDIAN_RULES`) : un crâne orangé le signale, même verrouillé. */
  guardian?: boolean
  /** Icônes des ressorts du niveau (anneau, révision…), discrètes, en haut à gauche. */
  icons?: readonly LucideIcon[]
  onSelect?: () => void
  /**
   * Raccourci de test caché : trois clics rapprochés sur la carte verrouillée
   * lancent tout de même le niveau.
   */
  onForceSelect?: () => void
  /** La carte prend le focus à l'ouverture de l'écran (suite d'une victoire) : Entrée la lance. */
  autoFocus?: boolean
  className?: string
  /** Classes du bouton de la carte (sa hauteur, notamment). */
  cardClassName?: string
}

/**
 * Carte d'un niveau, ou d'une partie, sur l'écran du monde. Maîtrisée, elle
 * est pleine et porte ses étoiles ; en cours, cernée ; à débloquer, estompée
 * et inerte. Sous elle, une barre découpée en parties montre les étoiles de
 * chacune.
 */
export function LevelCard({
  status,
  heading,
  caption,
  stars = null,
  games,
  name,
  guardian = false,
  icons = [],
  onSelect,
  onForceSelect,
  autoFocus = false,
  className,
  cardClassName,
}: LevelCardProps): ReactNode {
  const locked = status === 'locked'
  // Verrouillée, la carte reste inerte en apparence (`aria-disabled` plutôt que
  // `disabled`, qui avalerait les clics) : seul le triple clic l'ouvre.
  const forceSelect = useTapBurst(3, onForceSelect)
  const won = games?.filter((count) => count > 0).length ?? 0
  const summary = [
    name,
    guardian ? 'gardien' : null,
    STATUS_LABEL[status],
    stars ? `${stars} étoile${stars > 1 ? 's' : ''} sur ${MAX_STARS}` : null,
    games && games.length > 1 && !locked
      ? `${won} partie${won > 1 ? 's' : ''} gagnée${won > 1 ? 's' : ''} sur ${games.length}`
      : null,
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <div
      data-slot="level-card"
      data-status={status}
      data-guardian={guardian || undefined}
      className={cn('flex flex-col gap-2', className)}
    >
      <button
        type="button"
        aria-disabled={locked || undefined}
        aria-label={summary}
        autoFocus={autoFocus}
        onClick={locked ? forceSelect : onSelect}
        className={cn(
          'relative flex h-32 w-full flex-col items-center justify-center gap-1.5 rounded-xl border transition-[background-color,border-color,scale] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background short:h-24 short:gap-1 short:rounded-lg',
          status === 'complete' && 'border-transparent bg-secondary hover:bg-secondary/80',
          status === 'current' &&
            'border-foreground bg-card shadow-[0_0_0_1px_var(--foreground)] hover:bg-accent',
          locked && 'cursor-not-allowed border-border/60 bg-card/40 text-muted-foreground/60',
          !locked && 'cursor-pointer active:scale-[0.98]',
          cardClassName,
        )}
      >
        {locked && (
          <Lock aria-hidden className="absolute top-2 right-2 size-3.5 text-muted-foreground/50" />
        )}
        {!guardian && icons.length > 0 && (
          <span
            aria-hidden
            data-slot="level-card-rules"
            className="absolute top-2 left-2 flex gap-1 text-muted-foreground short:top-1.5 short:left-1.5"
          >
            {icons.map((Icon, i) => (
              <Icon key={i} className="size-3.5 short:size-3" />
            ))}
          </span>
        )}
        {guardian && (
          <Skull
            aria-hidden
            data-slot="level-card-guardian"
            className={cn(
              'absolute top-2 left-2 size-4 text-combo-fire drop-shadow-[0_0_6px_var(--combo-fire-glow)] short:top-1.5 short:left-1.5 short:size-3.5',
              locked && 'opacity-60 drop-shadow-none',
            )}
          />
        )}
        <span className="text-4xl leading-none font-bold tracking-tight short:text-3xl">
          {heading}
        </span>
        {caption && (
          <span className="text-xs leading-none font-medium text-muted-foreground">{caption}</span>
        )}
        {stars !== null && stars > 0 && <StarRow count={stars} />}
      </button>
      {/* Une seule partie : ses étoiles sont celles de la carte, la barre n'apprendrait rien. */}
      {games && games.length > 1 && !locked && <GameBar games={games} />}
    </div>
  )
}

/** Étoiles obtenues, sur trois. */
function StarRow({ count }: { count: number }) {
  return (
    <span aria-hidden className="flex gap-1">
      {Array.from({ length: MAX_STARS }, (_, i) => (
        <Star
          key={i}
          className={cn(
            'size-4 short:size-3.5',
            i < count
              ? 'fill-rating-star text-rating-star'
              : 'fill-rating-star-empty text-rating-star-empty',
          )}
        />
      ))}
    </span>
  )
}

/** Barre des parties d'un niveau : un segment par partie, garni d'autant de points que d'étoiles. */
function GameBar({ games }: { games: readonly number[] }) {
  return (
    <div
      data-slot="level-card-games"
      aria-hidden
      className="flex h-3 w-full gap-px overflow-hidden rounded-full"
    >
      {games.map((count, i) => (
        <span
          key={i}
          data-won={count > 0 || undefined}
          className={cn(
            'flex flex-1 items-center justify-center gap-[2px]',
            count > 0 ? 'bg-rating-star/25' : 'bg-muted',
          )}
        >
          {Array.from({ length: count }, (_, k) => (
            <span key={k} className="size-[3px] rounded-full bg-rating-star" />
          ))}
        </span>
      ))}
    </div>
  )
}
