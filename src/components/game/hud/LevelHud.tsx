import { useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import {
  AudioWaveform,
  Beer,
  Columns3,
  FileMusic,
  Flame,
  Guitar,
  Heart,
  HeartPulse,
  Skull,
} from 'lucide-react'

import { COMBO_RULES, GUARDIAN_RULES, HERO_RULES, ITEM_RULES, NOTATION } from '@/game/config'
import { isOnLastHeart } from '@/game/engine/danger'
import { heroKeyRoot } from '@/game/engine/hero'
import { heroInfo } from '@/game/heroes/catalog'
import { noteName } from '@/game/music/notes'
import { activeMs, isUntimed, livesLeft, maxLives, sectionIndex } from '@/game/engine/modifiers'
import { comboTier } from '@/game/engine/selectors'
import type { GameState } from '@/game/engine/types'
import { cn } from '@/lib/utils'
import { spring } from '@/theme/motion'
import { AssistChip } from './AssistChip'
import { ComboMeter } from './ComboMeter'
import { LevelProgress } from './LevelProgress'
import { LevelTimer } from './LevelTimer'
import { DangerGlow } from './DangerGlow'
import { ScaleChip } from './ScaleChip'
import { ItemChip } from './ItemChip'
import { ScoreCounter } from './ScoreCounter'

export interface LevelHudProps {
  state: GameState
  /**
   * Anneau d'une note de triade en cours : pastille « ×2 » en vert acide, sauf
   * pendant un combo, qui la garde bleue (les deux ×2 ne s'additionnent pas).
   */
  triadBoost?: boolean
  /**
   * Lampes en surchauffe : le score affiché est multiplié pour toute la partie
   * (1 : aucun effet), et une pastille orangée le rappelle.
   */
  scoreBoost?: number
  /** Élément posé en tête de la ligne, à gauche du titre (interrupteur de mode). */
  leading?: ReactNode
  /** Titre affiché (niveau et rang de la partie) ; par défaut, celui du niveau. */
  title?: string
  className?: string
}

/**
 * Vies d'un niveau qui en compte : un cœur par erreur permise (Passion
 * comprise), éteint à chaque erreur. Un cœur rendu par une note au cœur se
 * rallume d'un bref rebond.
 */
function LivesChip({ state, className }: { state: GameState; className?: string }) {
  const reduceMotion = useReducedMotion()
  const left = livesLeft(state)
  const total = maxLives(state)
  if (left === null || total === null) return null
  const regained = state.lastResult?.heart ? state.lastResult.id : null
  return (
    <span
      data-slot="level-lives"
      role="img"
      aria-label={`Vies : ${left} sur ${total}`}
      className={cn('inline-flex items-center gap-0.5', className)}
    >
      {Array.from({ length: total }, (_, i) => {
        const pop = regained !== null && i === left - 1 && !reduceMotion
        return (
          <motion.span
            key={pop ? `${i}-${regained}` : i}
            className="inline-flex"
            initial={pop ? { scale: 1.8 } : false}
            animate={{ scale: 1 }}
            transition={spring.bouncy}
          >
            <Heart
              aria-hidden
              className={cn(
                'size-3.5 transition-colors duration-300',
                i < left
                  ? 'fill-feedback-error text-feedback-error'
                  : 'fill-transparent text-muted-foreground/40',
              )}
            />
          </motion.span>
        )
      })}
    </span>
  )
}

const boostOf = (factor: number) => `+${Math.round((factor - 1) * 100)} %`

/**
 * Pastille du héros de la partie : son nom pour les lecteurs d'écran, et ce
 * qu'il faut garder à l'œil (tonalité d'Aura Crusher, gain de points).
 */
function HeroChip({ state, className }: { state: GameState; className?: string }) {
  const { hero } = state.perks
  const root = heroKeyRoot(state)
  const value =
    hero === 'aura-crusher'
      ? root === null
        ? ''
        : `${noteName(root, NOTATION)} majeur`
      : hero === 'eater-of-sanity'
        ? boostOf(HERO_RULES.eaterOfSanity.scoreFactor)
        : hero === 'malignant-monstrosity'
          ? boostOf(HERO_RULES.malignantMonstrosity.scoreFactor)
          : hero === 'mentor-of-satan'
            ? `×${HERO_RULES.mentorOfSatan.scoreFactor}`
            : ''
  const info = heroInfo(hero)
  return (
    <ItemChip
      active={hero !== 'none'}
      icon={Skull}
      value={value}
      label={`Héros ${info.name}, ${info.power}${hero === 'aura-crusher' && value ? ', tonalité :' : ''}`}
      tone="bg-boss-violet text-background"
      slot="level-hero"
      className={className}
    />
  )
}

/** Compteur incrémenté à chaque hausse de `value` : sert de clé pour rejouer une animation. */
function useRisePulse(value: number): number {
  const [tracked, setTracked] = useState({ value, pulse: 0 })
  if (value !== tracked.value) {
    setTracked({ value, pulse: value > tracked.value ? tracked.pulse + 1 : tracked.pulse })
  }
  return tracked.pulse
}

/**
 * Bandeau du haut : niveau, score, notes trouvées, temps restant, progression
 * et, pendant un combo, la jauge bleue sous la progression. Pendant un coup de
 * pouce, le cran suivant se remplit en ambre, une bonne réponse à la fois.
 * Le parent le positionne ; seul `LevelTimer` se re-rend à chaque frame
 * (`ComboMeter` écrit directement dans le DOM).
 *
 * Sur écran bas (≤ 420 px, téléphone à l'horizontale), tout tient sur une ligne
 * d'environ 36 px — titre, barre de progression extensible, compteur, temps —
 * pour laisser la hauteur au manche. L'ordre du DOM ne change pas : la ligne
 * du haut s'efface (`display: contents`) et la barre se glisse au milieu (`order`).
 */
export function LevelHud({
  state,
  triadBoost = false,
  scoreBoost = 1,
  leading,
  title,
  className,
}: LevelHudProps): ReactNode {
  const { level, correctCount, phase, score, combo, assist, scaleRun } = state
  const pulseId = useRisePulse(correctCount)
  const untimed = isUntimed(level)
  // Gardien : le combo s'enflamme (×3, orangé) après une longue série.
  const fire = phase === 'playing' && comboTier(state) === 'fire'
  // Révision : la section de cases de la note en cours.
  const sections = level.modifiers?.sections
  const section =
    sections && state.challengeShownAt !== null
      ? sections[
          sectionIndex(level, {
            elapsedMs: activeMs(state, state.challengeShownAt),
            correctCount,
          }) ?? 0
        ]
      : null
  const reduceMotion = useReducedMotion()
  // Dernier cœur (gardiens, et toute partie à vies) : le liseré rouge s'allume.
  // Partie chronométrée : c'est `LevelTimer` qui le porte, pour n'en avoir qu'un.
  const lastHeart = isOnLastHeart(state)

  return (
    <div
      data-slot="level-hud"
      data-phase={phase}
      className={cn('relative w-full select-none', className)}
    >
      <div
        data-slot="level-hud-content"
        className="flex flex-col gap-2 px-4 pt-2.5 pb-4 sm:px-6 short:h-9 short:flex-row short:items-center short:gap-3 short:py-0"
      >
        <div
          data-slot="level-hud-row"
          className="flex items-center gap-2 text-sm leading-none sm:gap-3 short:contents"
        >
          {leading}
          <span data-slot="level-title" className="truncate font-medium short:shrink-0">
            {title ?? level.title}
          </span>

          {/* Le parcours de gamme ne multiplie rien : la pastille du combo s'y retire. */}
          <ScoreCounter
            score={score * scoreBoost}
            comboActive={combo !== null && scaleRun === null}
            triadBoost={triadBoost}
            comboFire={fire}
            multiplier={fire ? GUARDIAN_RULES.fire.multiplier : COMBO_RULES.multiplier}
            className="short:shrink-0"
          />
          <ItemChip
            active={scoreBoost > 1}
            icon={Flame}
            value={`×${scoreBoost}`}
            label="Lampes en surchauffe : score multiplié par"
            tone="bg-combo-fire text-combo-fire-foreground"
            slot="level-score-boost"
            className="short:shrink-0"
          />
          <ItemChip
            active={state.perks.partition.length > 0}
            icon={FileMusic}
            value={`×${ITEM_RULES.partition.multiplier}`}
            label="Partoche de l’enfer : tes notes les plus fragiles, chacune trouvée multipliée par"
            tone="bg-assist text-assist-foreground"
            slot="level-partition"
            className="short:shrink-0"
          />
          <ItemChip
            active={state.perks.revive && !state.revived}
            icon={HeartPulse}
            value=""
            label="Médiator neuf : une seconde chance si la partie est perdue"
            tone="bg-feedback-success text-feedback-success-foreground"
            slot="level-pick"
            className="short:shrink-0"
          />
          <ItemChip
            active={state.perks.revealMs > 0 && state.revealFromMs === null}
            icon={Guitar}
            value=""
            label="Cordes neuves : les notes se nommeront au premier danger"
            tone="bg-secondary text-secondary-foreground"
            slot="level-strings"
            className="short:shrink-0"
          />
          <ItemChip
            active={state.perks.triadChance > 1}
            icon={Beer}
            value={`×${state.perks.triadChance}`}
            label="Bière : chance de triade multipliée par"
            tone="bg-triad text-triad-foreground"
            slot="level-beer"
            className="short:shrink-0"
          />
          <ItemChip
            active={state.perks.echo}
            icon={AudioWaveform}
            value={state.echoHeld ? '1/2' : ''}
            label={
              state.echoHeld
                ? 'Pédale d’écho : une erreur encaissée, la prochaine brise l’élan du combo'
                : 'Pédale d’écho : une erreur isolée ne brise pas l’élan du combo'
            }
            tone="bg-combo text-combo-foreground"
            slot="level-echo"
            className="short:shrink-0"
          />
          <HeroChip state={state} className="short:shrink-0" />
          <ItemChip
            active={section !== null && phase === 'playing'}
            icon={Columns3}
            value={section ? `${section.min}–${section.max}` : ''}
            label="Révision : notes entre les cases"
            tone="bg-secondary text-secondary-foreground"
            slot="level-section"
            className="short:shrink-0"
          />
          <LivesChip state={state} className="short:shrink-0" />
          <AssistChip assist={assist} className="short:shrink-0" />
          <ScaleChip run={scaleRun} className="short:shrink-0" />

          <span
            data-slot="level-count"
            className="ml-auto inline-flex items-baseline gap-1 tabular-nums whitespace-nowrap short:order-2 short:ml-0"
          >
            <motion.span
              key={pulseId}
              data-slot="level-count-value"
              className="inline-block font-medium"
              initial={pulseId > 0 && !reduceMotion ? { scale: 1.6 } : false}
              animate={{ scale: 1 }}
              transition={spring.bouncy}
            >
              {correctCount}
            </motion.span>
            <span data-slot="level-count-target" className="text-muted-foreground">
              / {level.targetCount}
            </span>
            <span
              data-slot="level-count-unit"
              className="text-xs text-muted-foreground max-sm:hidden"
            >
              notes
            </span>
          </span>

          {/* Partie à anneau : pas de compte à rebours, chaque note porte le sien. */}
          {!untimed && (
            <>
              <span
                aria-hidden
                data-slot="level-hud-separator"
                className="h-3.5 w-px bg-border short:order-2"
              />

              <LevelTimer state={state} lastHeart={lastHeart} className="short:order-2" />
            </>
          )}
        </div>

        {/* La jauge de combo se pose sous la progression, sans décaler la mise en page. */}
        <div data-slot="level-bars" className="relative short:order-1 short:min-w-16 short:flex-1">
          <LevelProgress
            value={correctCount}
            max={level.targetCount}
            pulseId={pulseId}
            pending={assist && { done: assist.total - assist.remaining, total: assist.total }}
          />
          <ComboMeter
            combo={combo}
            pausedAt={state.pausedAt ?? state.suspendedAt}
            bonusMs={state.perks.comboBonusMs}
            fire={fire}
          />
        </div>
      </div>

      {untimed && <DangerGlow active={lastHeart} />}
    </div>
  )
}
