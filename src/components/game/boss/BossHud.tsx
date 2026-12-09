import type { ReactNode } from 'react'
import {
  AudioWaveform,
  Beer,
  FileMusic,
  Flame,
  Guitar,
  Heart,
  HeartPulse,
  Skull,
} from 'lucide-react'

import { ItemChip } from '@/components/game/hud/ItemChip'
import { ScoreCounter } from '@/components/game/hud/ScoreCounter'
import { DangerGlow } from '@/components/game/hud/DangerGlow'
import { BOSS_RULES, HERO_RULES, ITEM_RULES } from '@/game/config'
import { heroInfo } from '@/game/heroes/catalog'
import {
  bossComboTier,
  bossInCriticalDanger,
  bossInDanger,
  bossMultiplier,
  type BossState,
} from '@/game/boss'
import { cn } from '@/lib/utils'
import { LifeBar } from './LifeBar'

export interface BossHudProps {
  state: BossState
  /** Élément posé en tête de la ligne, à gauche du titre (interrupteur de mode). */
  leading?: ReactNode
  /** Lampes en surchauffe : score affiché multiplié (1 : aucun effet). */
  scoreBoost?: number
  /** Partoche de l'enfer active : ses notes valent double. */
  partition?: boolean
  /** Bière active : multiplicateur de la chance des notes bonus (1 : aucun effet). */
  bonusChance?: number
  className?: string
}

/** Gain de points du héros à garder à l'œil, comme en partie classique ; rien s'il ne vaut que pour certaines notes. */
function heroValue(hero: BossState['perks']['hero']): string {
  if (hero === 'eater-of-sanity')
    return `+${Math.round((HERO_RULES.eaterOfSanity.scoreFactor - 1) * 100)} %`
  if (hero === 'mentor-of-satan') return `×${HERO_RULES.mentorOfSatan.scoreFactor}`
  return ''
}

/**
 * Bandeau du boss final : même gabarit que celui des niveaux (ligne unique sur
 * écran bas), avec deux barres à la place de la progression : la vie du joueur
 * (rouge, cœur) et celle du boss (violette, tête de mort), qui perd un segment
 * à chaque réussite et tombe à zéro quand le boss est vaincu ; le compteur dit
 * combien de coups lui ont été portés.
 */
export function BossHud({
  state,
  leading,
  scoreBoost = 1,
  partition = false,
  bonusChance = 1,
  className,
}: BossHudProps): ReactNode {
  const total = BOSS_RULES.bossLife
  // Palier du combo pour la prochaine note : la pastille du score en affiche le multiplicateur.
  const tier = state.phase === 'playing' ? bossComboTier(state.combo) : null
  // Vie du joueur au quart ou moins : liseré rouge sur le pourtour, plus vif sous un dixième.
  // Même règle que celle qui déclenche les cordes neuves.
  const lowLife = bossInDanger(state)
  const criticalLife = bossInCriticalDanger(state)
  return (
    <div
      data-slot="boss-hud"
      data-phase={state.phase}
      className={cn('relative w-full select-none', className)}
    >
      <div className="flex flex-col gap-2 px-4 pt-2.5 pb-4 sm:px-6 short:h-9 short:flex-row short:items-center short:gap-3 short:py-0">
        <div className="flex items-center gap-2 text-sm leading-none sm:gap-3 short:contents">
          {leading}
          <span data-slot="boss-title" className="truncate font-medium short:shrink-0">
            Boss final
          </span>
          <ScoreCounter
            score={state.score * scoreBoost}
            comboActive={tier !== null}
            comboFire={tier === 'fire'}
            multiplier={bossMultiplier(state.combo)}
            className="short:shrink-0"
          />
          {/* Consommables du combat, à côté du score, comme en partie classique. */}
          {/* Lampes : activées, elles multiplient le score affiché ; tombées en butin, les points suivants. */}
          <ItemChip
            active={scoreBoost > 1 || state.perks.scoreFactor > 1}
            icon={Flame}
            value={`×${scoreBoost * state.perks.scoreFactor}`}
            label="Lampes en surchauffe : score multiplié par"
            tone="bg-combo-fire text-combo-fire-foreground"
            slot="boss-score-boost"
            className="short:shrink-0"
          />
          <ItemChip
            active={partition}
            icon={FileMusic}
            value={`×${ITEM_RULES.partition.multiplier}`}
            label="Partoche de l’enfer : tes notes les plus fragiles, chacune frappée multipliée par"
            tone="bg-assist text-assist-foreground"
            slot="boss-partition"
            className="short:shrink-0"
          />
          <ItemChip
            active={state.perks.revive && !state.revived}
            icon={HeartPulse}
            value=""
            label="Médiator neuf : une seconde chance au K.O."
            tone="bg-feedback-success text-feedback-success-foreground"
            slot="boss-pick"
            className="short:shrink-0"
          />
          <ItemChip
            active={state.perks.revealMs > 0 && state.revealUntil === null}
            icon={Guitar}
            value=""
            label="Cordes neuves : les notes se nommeront quand ta vie sera basse"
            tone="bg-secondary text-secondary-foreground"
            slot="boss-strings"
            className="short:shrink-0"
          />
          <ItemChip
            active={bonusChance > 1}
            icon={Beer}
            value={`×${bonusChance}`}
            label="Bière : chance de note bonus multipliée par"
            tone="bg-triad text-triad-foreground"
            slot="boss-beer"
            className="short:shrink-0"
          />
          <ItemChip
            active={state.perks.echo}
            icon={AudioWaveform}
            value={state.echoHeld ? '1/2' : ''}
            label={
              state.echoHeld
                ? 'Pédale d’écho : un échec encaissé, le prochain rompt le combo'
                : 'Pédale d’écho : un échec isolé ne rompt pas le combo'
            }
            tone="bg-combo text-combo-foreground"
            slot="boss-echo"
            className="short:shrink-0"
          />
          {/* Héros du combat, s'il agit contre le boss : la pastille violette du mode classique. */}
          <ItemChip
            active={state.phase === 'playing' && state.perks.hero !== 'none'}
            icon={Skull}
            value={heroValue(state.perks.hero)}
            label={`Héros ${heroInfo(state.perks.hero).name}, ${heroInfo(state.perks.hero).boss ?? ''}`}
            tone="bg-boss-violet text-background"
            slot="boss-hero"
            className="short:shrink-0"
          />
          <span
            data-slot="boss-count"
            className="ml-auto inline-flex items-baseline gap-1 tabular-nums whitespace-nowrap short:order-2 short:ml-0"
          >
            <span className="font-medium">{total - state.bossLife}</span>
            <span className="text-muted-foreground">/ {total}</span>
            <span className="text-xs text-muted-foreground max-sm:hidden">coups</span>
          </span>
        </div>
        {/* Vie du joueur, puis celle du boss : un segment par coup à lui porter, qui tombe à chaque réussite. */}
        <div
          data-slot="boss-bars"
          className="relative flex flex-col gap-1.5 short:order-1 short:min-w-16 short:flex-1 short:gap-1"
        >
          <div className="flex items-center gap-2">
            <Heart aria-hidden className="size-3 shrink-0 fill-hud-life text-hud-life" />
            <LifeBar life={state.life} max={BOSS_RULES.life.max} />
          </div>
          <div className="flex items-center gap-2">
            <Skull aria-hidden className="size-3 shrink-0 text-boss-life" />
            <LifeBar
              tone="boss"
              life={state.bossLife}
              max={total}
              segments={total}
              label="Vie du boss"
              valueLabel={(value, max) =>
                `Boss : ${value} ${value > 1 ? 'coups restants' : 'coup restant'} sur ${max}`
              }
            />
          </div>
        </div>
      </div>

      <DangerGlow active={lowLife} critical={criticalLife} />
    </div>
  )
}
