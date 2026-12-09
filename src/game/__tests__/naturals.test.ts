import { describe, expect, it } from 'vitest'

import { createBossChart } from '@/game/boss'
import { createChallenge } from '@/game/engine/challenge'
import { createPair, heroPool, levelPositions } from '@/game/engine/hero'
import { createTriadVoicing, planTriad } from '@/game/engine/triad'
import { NO_PERKS } from '@/game/engine/types'
import {
  bossLevelIndex,
  getLevel,
  WORLDS,
  worldLevels,
  type LevelConfig,
} from '@/game/levels/levels'
import { isSharp } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'
import { scaleKindsFor } from '@/game/music/scales'
import { seededRandom } from '@/game/sim/simulate'
import { boardPositions } from '@/game/stats'

const tuning = STANDARD_TUNING
const sharpAt = (p: { stringIndex: number; fret: number }) =>
  isSharp(pitchClassAt(tuning, p.stringIndex, p.fret))

const levelsOfTier = (tier: number): LevelConfig[] =>
  worldLevels(WORLDS.find((w) => w.tier === tier)!).map(({ level }) => level)

describe('paliers 1 et 2 : notes naturelles seulement', () => {
  it('marque tous les niveaux de l’initiation et des paliers 1 et 2, et eux seuls', () => {
    for (const world of WORLDS) {
      for (const { level } of worldLevels(world)) {
        expect(level.naturalsOnly === true, level.id).toBe(world.tier <= 2)
      }
    }
  })

  it('laisse assez de cases sur chaque niveau : sept par corde, de 14 à 42 sur plusieurs cordes', () => {
    for (const tier of [1, 2]) {
      for (const level of levelsOfTier(tier)) {
        const positions = levelPositions(level, tuning)
        expect(positions.some(sharpAt)).toBe(false)
        const pcs = new Set(positions.map((p) => pitchClassAt(tuning, p.stringIndex, p.fret)))
        // Les sept notes naturelles restent toutes à trouver.
        expect(pcs.size, level.id).toBe(7)
        expect(positions.length, level.id).toBeGreaterThanOrEqual(
          level.strings.length === 1 ? 7 : 14,
        )
      }
    }
  })

  it('ne tire jamais de dièse, note ordinaire comme note du héros', () => {
    const random = seededRandom(3)
    for (const level of [...levelsOfTier(1), ...levelsOfTier(2)]) {
      let previous = null
      for (let i = 0; i < 200; i++) {
        previous = createChallenge(i, level, tuning, random, previous)
        expect(isSharp(previous.pc), level.id).toBe(false)
      }
      const pool = heroPool(level, tuning, { ...NO_PERKS, hero: 'nightmares-bearer' })
      expect(pool.positions.some(sharpAt)).toBe(false)
      // Aura Crusher : la voisine d'une note double reste naturelle.
      const positions = levelPositions(level, tuning)
      for (const p of positions) {
        const anchor = { id: 0, ...p, pc: pitchClassAt(tuning, p.stringIndex, p.fret) }
        const pair = createPair(anchor, positions, tuning, random)
        if (pair) expect(isSharp(pair.pc), level.id).toBe(false)
      }
      expect(boardPositions([level]).some(sharpAt)).toBe(false)
    }
  })

  it('garde les dièses à partir du palier 3', () => {
    const level = levelsOfTier(3)[0]
    expect(levelPositions(level, tuning).some(sharpAt)).toBe(true)
  })

  it('ne propose que des triades, et des gammes, sans dièse', () => {
    const random = seededRandom(11)
    for (const level of [...levelsOfTier(1), ...levelsOfTier(2)]) {
      if (level.strings.length < 3) continue
      for (let i = 0; i < 60; i++) {
        const voicing = createTriadVoicing(level, tuning, random)
        if (!voicing) continue
        expect(
          voicing.notes.some((n) => isSharp(n.pc)),
          level.id,
        ).toBe(false)
        // Même le mode tiré au sort par Nail Butcher reste naturel.
        for (const kind of scaleKindsFor(voicing.quality)) {
          const plan = planTriad(voicing, level, tuning, kind)
          expect(plan.scale?.shape.notes.some((n) => isSharp(n.pc)) ?? false, level.id).toBe(false)
        }
      }
    }
  })

  it('trouve encore des triades, gamme majeure comprise', () => {
    const random = seededRandom(5)
    const fullScale = levelsOfTier(1).find((l) => l.modifiers?.fullScale)!
    const voicing = createTriadVoicing(fullScale, tuning, random)
    expect(voicing).not.toBeNull()
    const plan = planTriad(voicing!, fullScale, tuning)
    expect(plan.scale?.shape.kind).toBe('diatonic')
  })

  it('compose la partition des boss des paliers 1 et 2 sans dièse', () => {
    for (const tier of [1, 2]) {
      const world = WORLDS.find((w) => w.tier === tier)!
      const level = getLevel(bossLevelIndex(world))
      for (const seed of [1, 2, 3]) {
        const notes = createBossChart(level, tuning, seededRandom(seed), 0)
        expect(notes.length).toBeGreaterThan(0)
        expect(notes.some((n) => isSharp(n.pc))).toBe(false)
      }
    }
  })
})
