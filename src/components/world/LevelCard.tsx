import { useEffect, useRef, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Lock, Skull, Star, type LucideIcon } from 'lucide-react'

import { MAX_STARS, type ProgressStatus } from '@/game/progress'
import { useTapBurst } from '@/hooks/useTapBurst'
import { cn } from '@/lib/utils'
import { ease, spring } from '@/theme/motion'
import { CardBurst } from './CardBurst'
import { PlayOnMount } from './PlayOnMount'
import { READY_GLOW } from './ready'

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
  /**
   * Victoire tout juste remportée sur ce niveau : le bloc bondit et s'éclaire
   * en prenant son nouvel état, ses étoiles s'y posent une à une.
   */
  celebrate?: boolean
  /** Partie gagnée (rang dans le niveau) dont le segment s'allume dans la barre des parties. */
  celebrateGame?: number | null
  /**
   * Prochaine partie à jouer : la carte prend le focus (Entrée la lance), son
   * contour passe en halo jaune et s'en détache, trois fois, pour l'annoncer.
   */
  announce?: boolean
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
  celebrate = false,
  celebrateGame = null,
  announce = false,
  className,
  cardClassName,
}: LevelCardProps): ReactNode {
  const locked = status === 'locked'
  const reduceMotion = useReducedMotion() ?? false
  const pop = celebrate && !reduceMotion
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (announce) button.current?.focus()
  }, [announce])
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
      <motion.button
        ref={button}
        type="button"
        aria-disabled={locked || undefined}
        aria-label={summary}
        onClick={locked ? forceSelect : onSelect}
        initial={false}
        animate={pop ? { scale: [1, 1.13, 0.96, 1] } : { scale: 1 }}
        transition={{ duration: 0.55, times: [0, 0.22, 0.6, 1], ease: ease.outExpo }}
        className={cn(
          'relative flex h-32 w-full flex-col items-center justify-center gap-1.5 rounded-xl border transition-[background-color,border-color,box-shadow,scale] duration-200 ease-out outline-none short:h-24 short:gap-1 short:rounded-lg',
          status === 'complete' && 'border-transparent bg-secondary hover:bg-secondary/80',
          status === 'current' &&
            'border-foreground bg-card shadow-[0_0_0_1px_var(--foreground)] hover:bg-accent',
          locked &&
            'cursor-not-allowed border-border/60 bg-card/40 text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          // Au focus, le contour passe en halo jaune : la carte est prête, Entrée la lance.
          !locked && cn('cursor-pointer active:scale-[0.98]', READY_GLOW),
          cardClassName,
        )}
      >
        {/* Victoire : le bloc s'embrase d'un éclat jaune, et une gerbe de feu en jaillit. */}
        {pop && (
          <PlayOnMount>
            <motion.span
              aria-hidden
              data-slot="level-card-flash"
              className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[radial-gradient(circle,color-mix(in_oklab,var(--rating-star)_55%,white)_0%,var(--rating-star)_45%,color-mix(in_oklab,var(--combo-fire)_70%,transparent)_100%)]"
              initial={{ opacity: 0.85 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.7, ease: ease.outExpo }}
            />
            <CardBurst />
          </PlayOnMount>
        )}
        {/* Prête à jouer : un contour jaune se détache du bloc, trois fois. */}
        {announce && <AnnounceRing className="rounded-2xl short:rounded-xl" />}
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
        {stars !== null && stars > 0 && (
          <PlayOnMount>
            <StarRow count={stars} pop={pop} />
          </PlayOnMount>
        )}
      </motion.button>
      {/* Une seule partie : ses étoiles sont celles de la carte, la barre n'apprendrait rien. */}
      {games && games.length > 1 && !locked && (
        <GameBar games={games} lit={pop ? celebrateGame : null} />
      )}
    </div>
  )
}

/**
 * Annonce d'un élément prêt à être joué (carte, bouton du boss) : son contour
 * s'en détache et s'évanouit, trois fois. Le parent est positionné (`relative`).
 */
export function AnnounceRing({ className }: { className?: string }): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  if (reduceMotion) return null
  return (
    <motion.span
      aria-hidden
      data-slot="announce-ring"
      className={cn(
        'pointer-events-none absolute -inset-1.5 border-2 border-rating-star shadow-[0_0_18px_color-mix(in_oklab,var(--rating-star)_60%,transparent)]',
        className,
      )}
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: [0, 1, 0], scale: [0.94, 1, 1.1] }}
      transition={{ duration: 0.9, ease: ease.outQuart, repeat: 2, repeatDelay: 0.12 }}
    />
  )
}

/** Étoiles obtenues, sur trois ; `pop` : celles gagnées se posent une à une. */
function StarRow({ count, pop = false }: { count: number; pop?: boolean }) {
  return (
    <span aria-hidden className="flex gap-1">
      {Array.from({ length: MAX_STARS }, (_, i) => (
        <motion.span
          key={i}
          className="flex"
          initial={pop && i < count ? { scale: 0, rotate: -60 } : false}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ ...spring.bouncy, delay: 0.2 + i * 0.14 }}
        >
          <Star
            className={cn(
              'size-4 short:size-3.5',
              i < count
                ? 'fill-rating-star text-rating-star'
                : 'fill-rating-star-empty text-rating-star-empty',
            )}
          />
        </motion.span>
      ))}
    </span>
  )
}

/**
 * Barre des parties d'un niveau : un segment par partie, garni d'autant de
 * points que d'étoiles ; `lit` : celui de la partie tout juste gagnée s'allume.
 */
function GameBar({ games, lit = null }: { games: readonly number[]; lit?: number | null }) {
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
            'relative flex flex-1 items-center justify-center gap-[2px]',
            count > 0 ? 'bg-rating-star/25' : 'bg-muted',
          )}
        >
          {i === lit && (
            <motion.span
              className="absolute inset-0 bg-rating-star"
              initial={{ opacity: 1 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.9, delay: 0.15, ease: ease.outQuart }}
            />
          )}
          {Array.from({ length: count }, (_, k) => (
            <span key={k} className="relative size-[3px] rounded-full bg-rating-star" />
          ))}
        </span>
      ))}
    </div>
  )
}
