import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Lock, Music2, Skull, Swords, Trophy } from 'lucide-react'

import { useMusicPreview } from '@/audio/music'
import { SubScreen } from '@/components/screen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import {
  beatenCount,
  CHALLENGES,
  challengeBeaten,
  challengeBossLife,
  MUSIC_STYLES,
  unlockChallengesForTesting,
  useChallengeRecords,
  useChallengesUnlocked,
  type Challenge,
  type ChallengeId,
  type ChallengeRecord,
} from '@/game/challenges'
import { HEROES } from '@/game/heroes'
import { TIERS, WORLDS } from '@/game/levels/levels'
import { bossBeaten, useProgress } from '@/game/progress'
import { useTapBurst } from '@/hooks/useTapBurst'
import { cn } from '@/lib/utils'
import { READY_GLOW } from '@/components/world/ready'
import { ChallengeCover, GradeBadge, LevelMeter, RecordStars } from './ChallengeParts'
import { cadenceLabel, cadenceSeconds, challengeTraits, gradeStyle } from './looks'

export interface ChallengesScreenProps {
  /** Challenge sélectionné à l'ouverture (le dernier choisi) ; à défaut, le premier jamais vaincu. */
  initial?: ChallengeId | null
  /** Retour à l'accueil (bouton, ou touche Échap). */
  onBack: () => void
  /** Lance le combat d'un challenge. */
  onFight: (id: ChallengeId) => void
  /** Sélection changée : retenue pour la prochaine visite. */
  onSelect?: (id: ChallengeId) => void
}

/** Boss du dernier palier de la campagne, qui garde l'entrée du mode. */
const GATEKEEPER = WORLDS.find((world) => world.tier === TIERS)!.boss.name

/**
 * Écran de sélection des challenges, façon jeu de rythme : à gauche, la liste
 * des boss, chacun dans sa boîte (emblème, morceau, description, difficulté
 * et intensité, meilleur résultat) ; à droite, le détail de celui qui est
 * sélectionné et le bouton du combat. Sa musique joue en aperçu dès qu'on s'y
 * arrête. ↑ ↓ pour parcourir, Entrée pour combattre. Avant la fin de la
 * campagne, l'écran se visite, mais les combats restent verrouillés.
 */
export function ChallengesScreen({
  initial,
  onBack,
  onFight,
  onSelect,
}: ChallengesScreenProps): ReactNode {
  const progress = useProgress()
  const records = useChallengeRecords()
  const unlocked = useChallengesUnlocked()
  // Essais : cinq appuis rapides sur un challenge, le bandeau ou le bouton verrouillés ouvrent le
  // mode, à part de la progression (le boss du palier 6 n'est pas compté vaincu).
  const tapLocked = useTapBurst(5, unlocked ? undefined : unlockChallengesForTesting)
  const [selectedId, setSelectedId] = useState<ChallengeId>(
    () =>
      initial ??
      CHALLENGES.find((challenge) => !challengeBeaten(records, challenge.id))?.id ??
      CHALLENGES[0].id,
  )
  const index = Math.max(
    0,
    CHALLENGES.findIndex((challenge) => challenge.id === selectedId),
  )
  const selected = CHALLENGES[index]
  useMusicPreview(selected.song)

  const options = useRef<(HTMLButtonElement | null)[]>([])
  const select = (next: number, focus = true) => {
    const target = CHALLENGES[Math.min(CHALLENGES.length - 1, Math.max(0, next))]
    setSelectedId(target.id)
    onSelect?.(target.id)
    const option = options.current[CHALLENGES.indexOf(target)]
    option?.scrollIntoView({ block: 'nearest' })
    if (focus) option?.focus({ preventScroll: true })
  }
  const fight = () => {
    if (unlocked) onFight(selected.id)
  }

  // Le challenge sélectionné prend le focus à l'ouverture : Entrée le combat.
  useEffect(() => {
    const option = options.current[index]
    option?.scrollIntoView({ block: 'nearest' })
    option?.focus({ preventScroll: true })
    // À l'ouverture seulement.
  }, []) // oxlint-disable-line react-hooks/exhaustive-deps

  const keys = useRef({ index, select })
  useEffect(() => {
    keys.current = { index, select }
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { index: at, select: go } = keys.current
      const step =
        event.key === 'ArrowDown'
          ? 1
          : event.key === 'ArrowUp'
            ? -1
            : event.key === 'PageDown'
              ? 3
              : event.key === 'PageUp'
                ? -3
                : null
      if (step !== null) {
        event.preventDefault()
        go(at + step)
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        go(event.key === 'Home' ? 0 : CHALLENGES.length - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <SubScreen
      slot="challenges-screen"
      eyebrow="Après la campagne"
      title="Challenges"
      onBack={onBack}
      trailing={
        <Badge variant="outline" data-slot="challenges-count" className="ml-auto gap-1.5">
          <Trophy aria-hidden className="size-3.5" />
          {beatenCount(records)} / {CHALLENGES.length} vaincus
        </Badge>
      }
      className="flex gap-4 overflow-hidden py-4 sm:gap-5 short:gap-3 short:py-2.5"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 short:gap-2">
        {!unlocked && (
          <p
            data-slot="challenges-locked"
            onClick={tapLocked}
            className="flex shrink-0 items-start gap-2.5 rounded-lg border border-dashed bg-muted/30 p-2.5 text-xs leading-snug text-muted-foreground short:p-1.5"
          >
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              <strong className="font-semibold text-foreground">Termine la campagne</strong> pour
              ouvrir les challenges : bats {GATEKEEPER}, le boss du palier {TIERS}. D’ici là, écoute
              ce qui t’attend.
            </span>
          </p>
        )}
        <div
          role="listbox"
          aria-label="Challenges"
          data-slot="challenge-list"
          className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1 py-1 short:gap-1.5"
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              fight()
            }
          }}
        >
          {CHALLENGES.map((challenge, i) => (
            <ChallengeBox
              key={challenge.id}
              ref={(node) => {
                options.current[i] = node
              }}
              challenge={challenge}
              record={records[challenge.id] ?? null}
              selected={i === index}
              onSelect={() => {
                select(i)
                tapLocked?.()
              }}
            />
          ))}
        </div>
      </div>
      <ChallengeDetail
        key={selected.id}
        challenge={selected}
        record={records[selected.id] ?? null}
        unlocked={unlocked}
        heroRallied={selected.heroTier !== undefined && bossBeaten(progress, selected.heroTier)}
        onFight={fight}
        onLockedTap={tapLocked}
      />
    </SubScreen>
  )
}

/** Boîte d'un challenge dans la liste : tout ce qu'il faut pour choisir. */
function ChallengeBox({
  ref,
  challenge,
  record,
  selected,
  onSelect,
}: {
  ref: (node: HTMLButtonElement | null) => void
  challenge: Challenge
  record: ChallengeRecord | null
  selected: boolean
  onSelect: () => void
}) {
  const { song } = challenge
  return (
    <button
      ref={ref}
      type="button"
      role="option"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      data-slot="challenge-box"
      data-challenge={challenge.id}
      data-grade={challenge.grade}
      style={gradeStyle(challenge.grade)}
      onClick={onSelect}
      className={cn(
        'relative flex w-full shrink-0 cursor-pointer items-center gap-3 overflow-hidden rounded-xl border p-2.5 pl-3.5 text-left transition-[border-color,background-color,box-shadow] duration-150 outline-none short:gap-2 short:rounded-lg short:p-1.5 short:pl-2.5',
        'focus-visible:ring-2 focus-visible:ring-ring',
        selected
          ? 'border-(--grade) bg-(--grade)/10 shadow-[0_0_0_1px_var(--grade),0_0_24px_-8px_var(--grade)]'
          : 'border-border bg-card/50 hover:border-(--grade)/60 hover:bg-card',
      )}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-(--grade)" />
      <ChallengeCover className="size-14 short:size-10" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-base leading-tight font-semibold short:text-sm">
            {challenge.name}
          </span>
          {record && <RecordStars stars={record.stars} className="shrink-0" />}
        </span>
        <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground short:text-[11px]">
          <Music2 aria-hidden className="size-3 shrink-0" />
          <span className="truncate">
            {song.title} · {MUSIC_STYLES[song.style]} · {song.bpm} BPM
          </span>
        </span>
        <span
          data-slot="challenge-description"
          className="line-clamp-2 text-xs leading-snug text-muted-foreground/90 short:line-clamp-1 short:text-[11px]"
        >
          {challenge.description}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5 self-stretch py-0.5 short:gap-1">
        <GradeBadge grade={challenge.grade} />
        <LevelMeter level={challenge.level} />
        {!record && (
          <span className="mt-auto text-[10px] text-muted-foreground short:hidden">Invaincu</span>
        )}
      </span>
    </button>
  )
}

/** Détail du challenge sélectionné : difficulté, morceau, singularités, record, et le combat. */
function ChallengeDetail({
  challenge,
  record,
  unlocked,
  heroRallied,
  onFight,
  onLockedTap,
}: {
  challenge: Challenge
  record: ChallengeRecord | null
  unlocked: boolean
  /** Le héros de ce boss a déjà rejoint le joueur. */
  heroRallied: boolean
  onFight: () => void
  /** Appui sur le bouton verrouillé (cinq rapides l'ouvrent pour les essais). */
  onLockedTap?: () => void
}) {
  const { song } = challenge
  const traits = challengeTraits(challenge)
  const hero = challenge.heroTier
    ? (HEROES.find((candidate) => candidate.tier === challenge.heroTier) ?? null)
    : null
  return (
    <aside
      data-slot="challenge-detail"
      data-challenge={challenge.id}
      aria-label={`${challenge.name}, détail`}
      style={gradeStyle(challenge.grade)}
      className="flex w-[42%] max-w-md min-w-60 shrink-0 flex-col overflow-hidden rounded-2xl border border-(--grade)/45 bg-card/70 shadow-[0_0_40px_-18px_var(--grade)]"
    >
      <header className="relative flex shrink-0 items-center gap-3 overflow-hidden border-b border-(--grade)/30 p-4 short:gap-2 short:p-2.5">
        <span
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_15%_0%,color-mix(in_oklab,var(--grade)_38%,transparent),transparent_70%)]"
        />
        <ChallengeCover className="size-20 rounded-xl short:size-12" />
        <div className="relative flex min-w-0 flex-col gap-1 short:gap-0.5">
          <p className="truncate text-xs text-muted-foreground short:text-[11px]">
            {challenge.epithet}
          </p>
          <h2 className="text-2xl leading-none font-bold tracking-tight short:text-lg">
            {challenge.name}
          </h2>
          <div className="mt-1 flex items-center gap-2 short:mt-0">
            <GradeBadge grade={challenge.grade} size="lg" />
            <LevelMeter level={challenge.level} segmentClassName="h-3 short:h-2.5" />
            <span className="text-xs text-muted-foreground tabular-nums">{challenge.level}/10</span>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 text-sm short:gap-2 short:p-2.5 short:text-xs">
        <p className="leading-snug text-muted-foreground">{challenge.description}</p>
        {traits.length > 0 && (
          <ul data-slot="challenge-traits" className="flex flex-wrap gap-1.5">
            {traits.map(({ id, icon: Icon, label }) => (
              <li
                key={id}
                className="inline-flex items-center gap-1 rounded-full border border-(--grade)/35 bg-(--grade)/10 px-2 py-0.5 text-xs short:text-[11px]"
              >
                <Icon aria-hidden className="size-3 text-(--grade)" />
                {label}
              </li>
            ))}
          </ul>
        )}
        <dl
          data-slot="challenge-song"
          className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs short:gap-y-0.5 short:text-[11px]"
        >
          <dt className="text-muted-foreground">Morceau</dt>
          <dd className="truncate font-medium">
            {song.title} <span className="text-muted-foreground">· {MUSIC_STYLES[song.style]}</span>
          </dd>
          <dt className="text-muted-foreground">Tempo</dt>
          <dd className="tabular-nums">
            {song.bpm} BPM, {cadenceLabel(challenge)} ({cadenceSeconds(challenge)})
          </dd>
          <dt className="text-muted-foreground">Combat</dt>
          <dd className="tabular-nums">
            {challengeBossLife(challenge)} coups à porter, environ{' '}
            {challenge.flawlessSeconds >= 60
              ? `${Math.round(challenge.flawlessSeconds / 60)} min`
              : `${challenge.flawlessSeconds} s`}{' '}
            sans faute
          </dd>
        </dl>
        <div
          data-slot="challenge-record"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-background/40 px-2.5 py-2 text-xs short:py-1.5 short:text-[11px]"
        >
          <Trophy aria-hidden className="size-3.5 text-rating-star" />
          {record ? (
            <>
              <RecordStars stars={record.stars} />
              <span className="tabular-nums">
                <span className="text-muted-foreground">Record </span>
                {record.score.toLocaleString('fr-FR')} pts
              </span>
              <span className="tabular-nums">
                <span className="text-muted-foreground">Série </span>
                {record.combo}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">Jamais vaincu</span>
          )}
        </div>
        {hero && (
          <p
            data-slot="challenge-hero"
            className="flex items-center gap-2 text-xs text-muted-foreground short:text-[11px]"
          >
            <Skull aria-hidden className="size-3.5 shrink-0 text-boss-violet" />
            {heroRallied ? (
              <span>
                <span className="font-medium text-foreground">{hero.name}</span> a déjà rejoint ta
                cause.
              </span>
            ) : (
              <span>
                Vaincu, il te rallie :{' '}
                <span className="font-medium text-foreground">{hero.power}</span>.
              </span>
            )}
          </p>
        )}
      </div>

      <footer className="flex shrink-0 flex-col items-center gap-1 border-t border-(--grade)/30 p-3 short:p-2">
        <Button
          size="lg"
          data-slot="challenge-fight"
          // Verrouillé, le bouton reste cliquable : ses appuis comptent pour le déblocage d'essai.
          aria-disabled={!unlocked || undefined}
          onClick={unlocked ? onFight : onLockedTap}
          className={cn('w-full', unlocked ? READY_GLOW : 'cursor-not-allowed opacity-50')}
        >
          {unlocked ? <Swords aria-hidden /> : <Lock aria-hidden />}
          {unlocked ? 'Combattre' : 'Verrouillé'}
        </Button>
        {unlocked && (
          <p className="text-[11px] text-muted-foreground pointer-coarse:hidden short:hidden">
            ou <Kbd>Entrée</Kbd> · <Kbd>↑</Kbd> <Kbd>↓</Kbd> pour choisir
          </p>
        )}
      </footer>
    </aside>
  )
}
