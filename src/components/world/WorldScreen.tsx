import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ChevronLeft, ChevronRight, GraduationCap, Lock, Skull, Swords } from 'lucide-react'

import { SubScreen } from '@/components/screen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { NOTATION } from '@/game/config'
import { tierLabel, WORLD_OFFSETS, WORLDS, type Stage, type World } from '@/game/levels/levels'
import { noteName } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'
import { useProgress, worldProgress, type LevelProgress, type Slot } from '@/game/progress'
import { useTapBurst } from '@/hooks/useTapBurst'
import { cn } from '@/lib/utils'
import { levelRules } from '@/components/game/level-rules'
import { LevelCard } from './LevelCard'

export interface WorldScreenProps {
  /** Monde affiché. */
  world: World
  /** Passe à un autre palier (flèches autour du palier). */
  onWorldChange: (world: World) => void
  /** Retour à l'accueil (bouton, ou touche Échap). */
  onBack: () => void
  /** Lance une partie d'un niveau. */
  onPlay: (slot: Slot) => void
  /** Lance le combat contre le boss du monde. */
  onBoss: () => void
  /** Initiation : rejoue l'entraînement, le prologue (clavier, puis notes naturelles corde par corde). */
  onPrologue?: () => void
  /**
   * Page ouverte (une par étape, puis le boss) : celle que le joueur avait
   * laissée ; à défaut, celle du niveau en cours.
   */
  initialPage?: number
  /** Page tournée : l'écran la retient pour la prochaine visite. */
  onPageChange?: (page: number) => void
  /** Niveau (index dans `LEVELS`) dont la carte prend le focus : la suite d'une victoire. */
  focusLevel?: number | null
}

/** Premier niveau de chaque étape, compté depuis le début du monde. */
const stageOffsets = (world: World) =>
  world.stages.map((_, i) =>
    world.stages.slice(0, i).reduce((count, stage) => count + stage.levels.length, 0),
  )
/** Glissé horizontal (px) qui tourne la page sur écran tactile. */
const SWIPE_PX = 60

/**
 * Écran du monde : ses étapes, une page chacune, puis son boss. Chaque niveau
 * se débloque quand le précédent est maîtrisé ; ses cartes lancent la partie
 * à jouer (la suivante, ou la plus faible d'un niveau maîtrisé, pour
 * l'améliorer). Flèches, touches ← → ou glissé pour changer de page ; la page
 * de départ est celle du niveau en cours.
 */
export function WorldScreen({
  world,
  onWorldChange,
  onBack,
  onPlay,
  onBoss,
  onPrologue,
  initialPage,
  onPageChange,
  focusLevel = null,
}: WorldScreenProps): ReactNode {
  const progress = useProgress()
  const levels = useMemo(() => worldProgress(progress, world), [progress, world])
  const STAGE_OFFSETS = stageOffsets(world)
  // Pages du monde : une par étape, puis celle du boss.
  const PAGES = world.stages.length + 1
  const BOSS_PAGE = world.stages.length
  const worldAt = WORLDS.indexOf(world)
  const firstLevel = WORLD_OFFSETS[worldAt]
  const stageOf = (levelIndex: number) =>
    STAGE_OFFSETS.findLastIndex((offset) => offset <= levelIndex - firstLevel)
  const locked = levels[0]?.status === 'locked'
  const bossOpen = levels.every((level) => level.status === 'complete')
  const [page, setPage] = useState(() => {
    if (initialPage !== undefined && initialPage >= 0 && initialPage < PAGES) return initialPage
    const current = levels.find((level) => level.status === 'current')
    return current ? stageOf(current.levelIndex) : locked ? 0 : BOSS_PAGE
  })
  const [direction, setDirection] = useState(1)
  const reduceMotion = useReducedMotion()

  const turn = (step: number) => {
    const next = page + step
    if (next < 0 || next >= PAGES) return
    setDirection(step)
    setPage(next)
    onPageChange?.(next)
  }
  const turnRef = useRef(turn)
  useEffect(() => {
    turnRef.current = turn
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') turnRef.current(-1)
      else if (event.key === 'ArrowRight') turnRef.current(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const swipeFrom = useRef<number | null>(null)
  const offset = reduceMotion ? 0 : 32

  return (
    <SubScreen
      slot="world-screen"
      eyebrow={locked ? 'Monde verrouillé' : 'Monde'}
      title={world.name}
      onBack={onBack}
      trailing={
        <div className="ml-auto flex items-center gap-0.5">
          {world.initiation && onPrologue && (
            <Button
              variant="ghost"
              size="sm"
              data-slot="world-prologue"
              className="mr-2 text-muted-foreground"
              onClick={onPrologue}
            >
              <GraduationCap aria-hidden />
              Entraînement
            </Button>
          )}
          <TierArrow
            side="previous"
            disabled={worldAt <= 0}
            onClick={() => onWorldChange(WORLDS[worldAt - 1])}
          />
          <Badge variant="outline" data-slot="world-tier">
            {locked && <Lock aria-hidden className="size-3" />}
            {tierLabel(world)}
          </Badge>
          <TierArrow
            side="next"
            disabled={worldAt >= WORLDS.length - 1}
            onClick={() => onWorldChange(WORLDS[worldAt + 1])}
          />
        </div>
      }
      className="flex flex-col overflow-hidden py-4 sm:py-6 short:py-2"
    >
      <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 items-stretch gap-1 sm:gap-4">
        <PageArrow side="previous" disabled={page === 0} onClick={() => turn(-1)} />
        <div
          className="flex min-h-0 min-w-0 flex-1 touch-pan-y flex-col"
          onPointerDown={(event) => (swipeFrom.current = event.clientX)}
          onPointerUp={(event) => {
            if (swipeFrom.current === null) return
            const dx = event.clientX - swipeFrom.current
            swipeFrom.current = null
            if (Math.abs(dx) >= SWIPE_PX) turn(dx < 0 ? 1 : -1)
          }}
        >
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.section
              key={page}
              data-slot="world-page"
              data-page={page === BOSS_PAGE ? 'boss' : world.stages[page].id}
              className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 short:gap-2.5"
              initial={{ opacity: 0, x: direction * offset }}
              animate={{ opacity: 1, x: 0, transition: { duration: 0.22, ease: 'easeOut' } }}
              exit={{ opacity: 0, x: -direction * offset, transition: { duration: 0.14 } }}
            >
              {page === BOSS_PAGE ? (
                <BossPage world={world} open={bossOpen} onFight={onBoss} />
              ) : (
                <StagePage
                  stage={world.stages[page]}
                  levels={levels.slice(
                    STAGE_OFFSETS[page],
                    STAGE_OFFSETS[page] + world.stages[page].levels.length,
                  )}
                  onPlay={onPlay}
                  focusLevel={focusLevel}
                />
              )}
            </motion.section>
          </AnimatePresence>
          <PageDots
            page={page}
            pages={PAGES}
            bossPage={BOSS_PAGE}
            onSelect={(next) => turn(next - page)}
          />
        </div>
        <PageArrow side="next" disabled={page === PAGES - 1} onClick={() => turn(1)} />
      </div>
    </SubScreen>
  )
}

function PageArrow({
  side,
  disabled,
  onClick,
}: {
  side: 'previous' | 'next'
  disabled: boolean
  onClick: () => void
}) {
  const Icon = side === 'previous' ? ChevronLeft : ChevronRight
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={side === 'previous' ? 'Étape précédente' : 'Étape suivante'}
      disabled={disabled}
      onClick={onClick}
      className="size-10 shrink-0 self-center disabled:opacity-0"
    >
      <Icon className="size-7" />
    </Button>
  )
}

/** Flèche discrète de passage d'un palier à l'autre. */
function TierArrow({
  side,
  disabled,
  onClick,
}: {
  side: 'previous' | 'next'
  disabled: boolean
  onClick: () => void
}) {
  const Icon = side === 'previous' ? ChevronLeft : ChevronRight
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={side === 'previous' ? 'Palier précédent' : 'Palier suivant'}
      disabled={disabled}
      onClick={onClick}
      className="size-8 disabled:opacity-30"
    >
      <Icon className="size-4" />
    </Button>
  )
}

/** Repère des pages : une pastille par étape, puis le boss. */
function PageDots({
  page,
  pages: PAGES,
  bossPage: BOSS_PAGE,
  onSelect,
}: {
  page: number
  pages: number
  bossPage: number
  onSelect: (page: number) => void
}) {
  return (
    <nav
      aria-label="Étapes du monde"
      className="flex shrink-0 justify-center gap-1 pt-4 short:pt-1.5"
    >
      {Array.from({ length: PAGES }, (_, i) => (
        <button
          key={i}
          type="button"
          aria-label={i === BOSS_PAGE ? 'Boss' : `Étape ${i + 1}`}
          aria-current={i === page ? 'step' : undefined}
          onClick={() => onSelect(i)}
          className="group flex h-5 w-5 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            className={cn(
              'rounded-full transition-all duration-200',
              i === page
                ? 'h-1.5 w-4 bg-foreground'
                : 'size-1.5 bg-muted-foreground/40 group-hover:bg-muted-foreground',
            )}
          />
        </button>
      ))}
    </nav>
  )
}

function PageTitle({
  eyebrow,
  title,
  large = false,
}: {
  eyebrow: string
  title: string
  large?: boolean
}) {
  return (
    <header className="flex shrink-0 flex-col items-center gap-1.5 text-center short:gap-0.5">
      <p className="text-sm text-muted-foreground short:text-xs">{eyebrow}</p>
      <h2
        className={cn(
          'font-bold tracking-tight',
          large ? 'text-5xl sm:text-7xl short:text-4xl' : 'text-3xl sm:text-4xl short:text-2xl',
        )}
      >
        {title}
      </h2>
    </header>
  )
}

function StagePage({
  stage,
  levels,
  onPlay,
  focusLevel,
}: {
  stage: Stage
  levels: readonly LevelProgress[]
  onPlay: (slot: Slot) => void
  focusLevel: number | null
}) {
  const play = (levelIndex: number, game: number | null) =>
    game === null ? undefined : () => onPlay({ levelIndex, game })
  // Raccourci de test : un niveau verrouillé s'ouvre sur sa première partie.
  const force = (levelIndex: number) => () => onPlay({ levelIndex, game: 0 })
  return (
    <>
      <PageTitle eyebrow={`Étape ${stage.number}`} title={stage.title} />
      {stage.kind === 'strings' && (
        <div className="grid w-full max-w-lg grid-cols-3 gap-x-5 gap-y-5 short:max-w-none short:grid-cols-6 short:gap-x-3">
          {stage.levels.map(({ level }, i) => {
            const progress = levels[i]
            const stringIndex = level.strings[0]
            return (
              <LevelCard
                key={level.id}
                status={progress.status}
                heading={noteName(pitchClassAt(STANDARD_TUNING, stringIndex, 0), NOTATION)}
                caption={`corde ${STANDARD_TUNING.strings.length - stringIndex}`}
                stars={progress.rating}
                games={progress.stars}
                name={level.title}
                onSelect={play(progress.levelIndex, progress.game)}
                onForceSelect={force(progress.levelIndex)}
                autoFocus={progress.levelIndex === focusLevel}
              />
            )
          })}
        </div>
      )}
      {stage.kind === 'positions' && (
        <div className="grid w-full max-w-lg grid-cols-3 gap-5 short:max-w-md short:gap-4">
          {stage.levels.map(({ level }, i) => {
            const progress = levels[i]
            const [rank, word] = level.title.split(' ')
            return (
              <LevelCard
                key={level.id}
                status={progress.status}
                heading={
                  <span className="flex flex-col items-center">
                    {rank}
                    <span className="text-base font-semibold tracking-normal short:text-sm">
                      {word}
                    </span>
                  </span>
                }
                caption={`cases ${level.frets.min} à ${level.frets.max}`}
                stars={progress.rating}
                games={progress.stars}
                name={`${level.title}, cases ${level.frets.min} à ${level.frets.max}`}
                onSelect={play(progress.levelIndex, progress.game)}
                onForceSelect={force(progress.levelIndex)}
                autoFocus={progress.levelIndex === focusLevel}
              />
            )
          })}
        </div>
      )}
      {stage.kind === 'neck' && (
        // Une carte par niveau, numérotée, dans une grille qui défile ; les gardiens portent leur crâne.
        <div
          data-slot="world-games"
          className="min-h-0 w-full max-w-lg flex-1 overflow-y-auto px-1 py-1"
        >
          <div className="grid grid-cols-3 gap-4 short:grid-cols-5 short:gap-2.5">
            {stage.levels.map(({ level }, i) => {
              const progress = levels[i]
              return (
                <LevelCard
                  key={level.id}
                  status={progress.status}
                  heading={i + 1}
                  stars={progress.rating}
                  name={level.title}
                  guardian={level.guardian}
                  icons={levelRules(level).map((rule) => rule.icon)}
                  onSelect={play(progress.levelIndex, progress.game)}
                  onForceSelect={force(progress.levelIndex)}
                  autoFocus={progress.levelIndex === focusLevel}
                  cardClassName="h-28 short:h-16"
                />
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}

function BossPage({ world, open, onFight }: { world: World; open: boolean; onFight: () => void }) {
  // Raccourci de test caché : trois clics sur l'emblème lancent le boss, même verrouillé.
  const forceFight = useTapBurst(3, open ? undefined : onFight)
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 short:gap-2.5">
      <PageTitle eyebrow={world.boss.stage} title={world.boss.name} large />
      {/* En attendant l'illustration du boss : son emblème. */}
      <div
        aria-hidden
        onClick={forceFight}
        className="flex size-36 items-center justify-center rounded-full border border-border bg-card/60 short:size-20"
      >
        <Skull className="size-16 text-muted-foreground/70 short:size-9" strokeWidth={1.25} />
      </div>
      <div className="flex flex-col items-center gap-2 short:gap-1">
        <Button size="lg" disabled={!open} onClick={onFight}>
          <Swords aria-hidden />
          Combattre
        </Button>
        {!open && (
          <p className="text-xs text-muted-foreground">
            Maîtrise les trois étapes pour l’affronter.
          </p>
        )}
      </div>
    </div>
  )
}
