import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'

import type { Random } from '@/game/engine/challenge'
import { bossLevelIndex, getLevel, WORLD, type LevelConfig, type World } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { STANDARD_TUNING, type Tuning } from '@/game/music/tuning'
import { BOSS_RULES, ITEM_RULES } from '@/game/config'
import type { FretPosition } from '@/game/engine/types'
import type { ConsumableId } from '@/game/items/catalog'
import { createBossChart, type ChartRules } from './chart'
import { bossLootCandidates, planBossLoot, type BossLootDrop } from './loot'
import { BOSS_SPEED, bossTravelAt, useBossSpeed } from './speed'
import { bossReducer, createBossState, nextBossEventAt, type BossRules } from './reducer'
import {
  NO_BOSS_LOOT,
  NO_BOSS_PERKS,
  type BossAction,
  type BossLootStock,
  type BossPerks,
  type BossState,
} from './types'

const now = () => performance.now()

/**
 * Attente avant de vérifier qu'une fenêtre est close (ms), ou `null` si elle
 * l'est déjà (`now` au-delà de `missAt`). Un minuteur peut se réveiller un rien
 * trop tôt (délai tronqué, horloge arrondie) : on revérifie alors.
 */
export function missCheckDelay(missAt: number, now: number): number | null {
  return now > missAt ? null : Math.ceil(missAt - now) + 1
}

/**
 * Boss hors campagne (un challenge) : son terrain, et ses réglages à la vitesse
 * de défilement choisie, qui servent à la partition comme au jugement.
 */
export interface BossSetup {
  level: LevelConfig
  rulesFor: (speedPercent: number) => BossRules & ChartRules
}

/** Consommables d'un combat : ceux du réducteur, et ceux qui façonnent la partition. */
export interface BossLoadout {
  perks?: BossPerks
  /** Partoche de l'enfer : cases d'où tirer les notes du boss. */
  positions?: readonly FretPosition[]
  /** Bière : chance d'une note bonus multipliée (bornée à 1). */
  bonusChance?: number
  /**
   * Butin : consommables qui peuvent tomber en plein combat (`pool`, la réserve
   * du butin), et ce qu'apporteraient partoche et cordes neuves (voir `planBossLoot`).
   */
  loot?: BossLootStock & { pool: readonly ConsumableId[] }
}

/** Règles d'une partition, chance des notes bonus multipliée par la bière (bornée à 1). */
const withBonusChance = (rules: ChartRules, bonusChance: number): ChartRules =>
  bonusChance === 1
    ? rules
    : { ...rules, bonus: { ...rules.bonus, chance: Math.min(1, rules.bonus.chance * bonusChance) } }

export interface BossGameOptions {
  tuning?: Tuning
  /** Hasard injectable (tests) ; `Math.random` par défaut. */
  random?: Random
  /** Niveau dont le boss reprend le périmètre (cordes, cases). */
  levelIndex?: number
  /** Monde dont on affronte le boss : il règle la cadence (palier 4 par défaut). */
  world?: World
  /** Boss hors campagne : son terrain et ses réglages remplacent ceux du monde. */
  setup?: BossSetup
}

/**
 * Réglages du boss d'un monde : la cadence se resserre selon son `tempo`
 * (1 au palier 4) : écart entre les notes et durée des tenues. La course des
 * fantômes, elle, ne dépend pas du monde : leur trajet (notes ordinaires et
 * bonus) ne suit que `speedPercent`, la vitesse choisie dans les réglages
 * (100 : `BOSS_RULES.travelMs`, voir `BOSS_SPEED`). Les fenêtres de jugement ne
 * bougent pas. À partir de `BOSS_RULES.bonus.onBeatFromTier`, les notes bonus
 * tombent sur le temps.
 */
export function bossRulesFor(world: World, speedPercent: number = BOSS_SPEED.default): ChartRules {
  const k = world.boss.tempo
  const onBeat = world.tier >= BOSS_RULES.bonus.onBeatFromTier
  const distinctFret = world.tier >= BOSS_RULES.distinctFretFromTier
  if (k === 1 && speedPercent === BOSS_SPEED.default && !onBeat && !distinctFret) return BOSS_RULES
  const scale = (ms: number) => Math.round(ms * k)
  const travel = (ms: number) => bossTravelAt(ms, speedPercent)
  return {
    ...BOSS_RULES,
    travelMs: travel(BOSS_RULES.travelMs),
    intervalMs: scale(BOSS_RULES.intervalMs),
    distinctFret,
    bonus: { ...BOSS_RULES.bonus, travelMs: travel(BOSS_RULES.bonus.travelMs), onBeat },
    hold: { ...BOSS_RULES.hold, durationMs: scale(BOSS_RULES.hold.durationMs) },
  }
}

/**
 * Boss final : relie le réducteur pur à l'horloge (`performance.now()`) et aux
 * entrées. Une minuterie juge « raté » chaque note dont la fenêtre se ferme
 * sans frappe ; l'affichage, lui, suit les images (voir `BossLayer`).
 */
export function useBossGame(options: BossGameOptions = {}) {
  const tuning = options.tuning ?? STANDARD_TUNING
  const random = options.random ?? Math.random
  const world = options.world ?? WORLD
  const setup = options.setup
  const speed = useBossSpeed().percent
  const bossRules: ChartRules = useMemo(
    () => (setup ? setup.rulesFor(speed) : bossRulesFor(world, speed)),
    [setup, world, speed],
  )
  // Jugement : les réglages du boss hors campagne, sinon ceux de `BOSS_RULES`.
  const rules: BossRules = useMemo(
    () => (setup ? setup.rulesFor(BOSS_SPEED.default) : BOSS_RULES),
    [setup],
  )
  // Le boss se joue sur tout le manche de son monde, sauf niveau imposé.
  const level = setup?.level ?? getLevel(options.levelIndex ?? bossLevelIndex(world))
  const reduce = useCallback(
    (current: BossState, action: BossAction): BossState => bossReducer(current, action, rules),
    [rules],
  )
  const [state, dispatch] = useReducer(reduce, undefined, () => createBossState(rules))
  // Butin du combat et allonge de la partition, fixés au départ : une partition
  // retaillée en reprend les mêmes.
  const plan = useRef<{ loot: readonly BossLootDrop[]; extraLife: number }>({
    loot: [],
    extraLife: 0,
  })

  const start = useCallback(
    ({ perks = NO_BOSS_PERKS, positions, bonusChance = 1, loot }: BossLoadout = {}) => {
      const t = now()
      const rules = withBonusChance(bossRules, bonusChance)
      const armed: BossPerks = {
        ...perks,
        partition: positions ?? perks.partition,
        bonusChance,
        loot: loot ? { partition: loot.partition, revealMs: loot.revealMs } : NO_BOSS_LOOT,
      }
      // Butin : réparti au départ sur les notes du boss (voir `planBossLoot`).
      const drops = planBossLoot(rules, bossLootCandidates(armed, loot?.pool ?? []), random)
      // Médiator neuf : la vie qu'il rendra allonge la partition d'autant, qu'il
      // soit activé ou qu'il puisse tomber en butin.
      const extraLife =
        perks.revive || drops.some((drop) => drop.id === 'pick')
          ? BOSS_RULES.life.max * ITEM_RULES.pick.bossLifeShare
          : 0
      plan.current = { loot: drops, extraLife }
      const notes = createBossChart(level, tuning, random, t, rules, {
        positions,
        extraLife,
        loot: drops,
      })
      dispatch({ type: 'start', now: t, notes, perks: armed })
    },
    [level, tuning, random, bossRules],
  )

  // Bière ou partoche tombées en butin : les notes pas encore parties se
  // retaillent selon elles, à l'instant même (après une reprise, si le combat
  // est suspendu).
  const { reshapeDue, phase, suspendedAt, notes: chart, perks: current } = state
  useEffect(() => {
    if (!reshapeDue || phase !== 'playing' || suspendedAt !== null) return
    const t = now()
    const notes = createBossChart(
      level,
      tuning,
      random,
      t,
      withBonusChance(bossRules, current.bonusChance),
      {
        positions: current.partition,
        extraLife: plan.current.extraLife,
        loot: plan.current.loot,
        from: { notes: chart, at: t },
      },
    )
    dispatch({ type: 'reshape', base: chart, notes })
  }, [reshapeDue, phase, suspendedAt, chart, current, level, tuning, random, bossRules])

  const press = useCallback((pc: PitchClass) => dispatch({ type: 'press', pc, at: now() }), [])
  const release = useCallback((pc: PitchClass) => dispatch({ type: 'release', pc, at: now() }), [])
  const suspend = useCallback(() => dispatch({ type: 'suspend', at: now() }), [])
  const resume = useCallback(() => dispatch({ type: 'resume', at: now() }), [])

  // Fenêtre de la note en cours close sans frappe : raté ; maintien arrivé à
  // son terme : tenu. Le minuteur revérifie tant que l'instant n'est pas
  // réellement passé, sans quoi un réveil précoce laisserait la note sans
  // jugement (et la partie sans fin).
  const missAt = nextBossEventAt(state, rules)
  useEffect(() => {
    if (missAt === null) return
    let timer = 0
    const check = () => {
      const t = now()
      const delay = missCheckDelay(missAt, t)
      if (delay === null) dispatch({ type: 'tick', at: t })
      else timer = window.setTimeout(check, delay)
    }
    check()
    return () => window.clearTimeout(timer)
  }, [missAt])

  return {
    state,
    start,
    press,
    release,
    suspend,
    resume,
    tuning,
    level,
    /** Réglages du jugement (vie du boss comprise). */
    rules,
    /** Réglages de la partition (cadence, trajet, notes bonus et tenues). */
    chartRules: bossRules,
  }
}
