import { describe, expect, it } from 'vitest'

import { GAME_FEEL, MODIFIER_RULES } from '@/game/config'
import {
  FULL_NECK_LEVEL,
  LEVELS,
  maxAverageReactionMs,
  notesForPace,
  WORLD,
  WORLD_LEVELS,
  WORLD_OFFSETS,
  WORLDS,
  worldLevels,
  worldOfLevel,
  stageIndexOf,
  bossLevelIndex,
  INITIATION,
  tierLabel,
  TIERS,
} from '@/game/levels/levels'
import { bossRulesFor } from '@/game/boss'
import { BOSS_RULES } from '@/game/config'

describe('difficulté réglée sur un temps de réaction', () => {
  it('compte les notes d’une partie selon sa durée, révélations comprises', () => {
    expect(notesForPace(30_000, 4650)).toBe(6)
    expect(notesForPace(45_000, 4650)).toBe(9)
    expect(notesForPace(120_000, 4650)).toBe(24)
    // n réponses à 4,65 s et n − 1 révélations tiennent dans les 30 s.
    expect(6 * 4650 + 5 * GAME_FEEL.holdAfterCorrectMs).toBeLessThanOrEqual(30_000)
  })

  it('cale cordes et positions sur la réaction cible du monde, quelle que soit leur durée', () => {
    for (const { levels } of WORLD.stages.slice(0, 2)) {
      for (const { level } of levels) {
        expect(Math.abs(maxAverageReactionMs(level) - WORLD.targetReactionMs)).toBeLessThan(200)
      }
    }
  })
})

describe('monde Hope Smasher (palier 4)', () => {
  it('est un palier intermédiaire : 4,65 s de réaction moyenne', () => {
    expect(WORLD).toMatchObject({ tier: 4, tiers: 6, targetReactionMs: 4650 })
  })

  it('maîtrise les notes corde par corde : six cordes, une partie de 2 minutes chacune', () => {
    const [strings] = WORLD.stages
    expect(strings.levels.map(({ level }) => level.strings)).toEqual([[0], [1], [2], [3], [4], [5]])
    for (const { level, games } of strings.levels) {
      expect(games).toBe(1)
      expect(level).toMatchObject({
        durationMs: 120_000,
        targetCount: 24,
        frets: { min: 1, max: 12 },
      })
    }
    expect(strings.levels[0].level.title).toBe('Corde de Mi grave')
    expect(strings.levels[5].level.title).toBe('Corde de Mi aigu')
  })

  it('puis position par position : dix parties de 45 s sur les cases 1–5, 5–8 et 8–12', () => {
    const positions = WORLD.stages[1].levels
    expect(positions.map(({ level }) => level.frets)).toEqual([
      { min: 1, max: 5 },
      { min: 5, max: 8 },
      { min: 8, max: 12 },
    ])
    expect(positions.map(({ level }) => level.number)).toEqual([2, 3, 4])
    for (const { level, games } of positions) {
      expect(games).toBe(10)
      expect(level).toMatchObject({
        durationMs: 45_000,
        targetCount: 9,
        strings: [0, 1, 2, 3, 4, 5],
      })
    }
  })

  it('puis tout le manche : quinze parties de 2 minutes, de plus en plus rapides, avant le boss', () => {
    const neck = WORLD.stages[2].levels
    expect(neck).toHaveLength(15)
    expect(neck[0].level).toBe(FULL_NECK_LEVEL)
    expect(FULL_NECK_LEVEL).toMatchObject({ number: 5, durationMs: 120_000, targetCount: 24 })
    for (const { level, games } of neck) {
      expect(games).toBe(1)
      expect(level.strings).toEqual([0, 1, 2, 3, 4, 5])
      expect(level.durationMs).toBe(120_000)
    }
    // L'allure monte en dents de scie : un répit suit chaque gardien.
    expect(neck.map(({ level }) => level.targetCount)).toEqual([
      24, 24, 26, 26, 27, 26, 27, 29, 29, 30, 29, 30, 30, 32, 33,
    ])
    expect(neck[14].level.modifiers?.ringMs).toBe(3230)
    expect(WORLD.boss).toMatchObject({ name: 'Hope Smasher', stage: 'Abomination' })
  })

  it('clôt chaque acte de cinq parties par un gardien, le plus rapide de l’acte', () => {
    const neck = WORLD.stages[2].levels.map(({ level }) => level)
    expect(neck.flatMap((level, i) => (level.guardian ? [i + 1] : []))).toEqual([5, 10, 15])
    expect(neck.map((level) => level.title).filter((title) => title.startsWith('Gardien'))).toEqual(
      ['Gardien I · 5/15', 'Gardien II · 10/15', 'Gardien III · 15/15'],
    )
    // Allure d'une partie : la réaction moyenne qui la gagne tout juste.
    for (const act of [0, 5, 10]) {
      const paces = neck.slice(act, act + 5).map(maxAverageReactionMs)
      expect(paces[4]).toBe(Math.min(...paces))
    }
    expect(LEVELS.filter((level) => level.guardian)).toHaveLength(3 * WORLDS.length)
  })

  it('vient après les paliers 1 à 3 dans LEVELS', () => {
    const from = WORLD_OFFSETS[WORLDS.indexOf(WORLD)]
    expect(worldLevels(WORLD)).toEqual(WORLD_LEVELS.slice(from, from + worldLevels(WORLD).length))
  })

  it('range ses niveaux dans l’ordre du déblocage, chacun sous un identifiant unique', () => {
    expect(LEVELS).toHaveLength(WORLD_LEVELS.length)
    expect(new Set(LEVELS.map((level) => level.id)).size).toBe(LEVELS.length)
    const from = WORLD_OFFSETS[WORLDS.indexOf(WORLD)]
    expect(LEVELS.map((level) => level.id).slice(from, from + 7)).toEqual([
      'string-0',
      'string-1',
      'string-2',
      'string-3',
      'string-4',
      'string-5',
      'position-1',
    ])
  })
})

describe('initiation, puis paliers 1 à 6', () => {
  const neckOf = (world: (typeof WORLDS)[number]) =>
    world.stages[2].levels.map(({ level }) => level)

  it('s’enchaînent de l’initiation au palier 6, chacun partant de l’allure où finit le précédent', () => {
    // La campagne s'arrête au palier 6 : les challenges prennent le relais.
    expect(TIERS).toBe(6)
    expect(WORLDS.map((world) => world.tier)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(WORLDS.map((world) => [world.targetReactionMs, world.finalReactionMs])).toEqual([
      [9500, 7000],
      [7000, 6100],
      [6100, 5300],
      [5300, 4650],
      [4650, 3200],
      [3200, 2200],
      [2200, 1500],
    ])
    for (let i = 1; i < WORLDS.length; i++) {
      expect(WORLDS[i].targetReactionMs).toBe(WORLDS[i - 1].finalReactionMs)
    }
  })

  it('reprennent la structure du palier 4 : mêmes étapes, mêmes ressorts, plus rapides', () => {
    for (const world of WORLDS) {
      expect(world.stages.map((stage) => stage.levels.length)).toEqual([6, 3, 15])
      const neck = neckOf(world)
      expect(neck.flatMap((level, i) => (level.guardian ? [i + 1] : []))).toEqual([5, 10, 15])
      // Le dernier gardien se gagne tout juste à l'allure finale du monde.
      expect(Math.abs(maxAverageReactionMs(neck[14]) - world.finalReactionMs)).toBeLessThan(
        world.finalReactionMs * 0.03,
      )
      for (const { level } of world.stages[0].levels) {
        expect(Math.abs(maxAverageReactionMs(level) - world.targetReactionMs)).toBeLessThan(
          world.targetReactionMs * 0.03,
        )
      }
    }
  })

  it('calent l’anneau sur le plafond de réaction des trois gardiens, seuls à en porter, sans chrono', () => {
    for (const world of WORLDS) {
      const neck = neckOf(world)
      const ringed = neck.flatMap((level, i) => (level.modifiers?.ringMs ? [i + 1] : []))
      // Seuls les trois gardiens portent un anneau.
      expect(ringed).toEqual([5, 10, 15])
      for (const level of neck) {
        const ring = level.modifiers?.ringMs
        if (ring === undefined) continue
        expect(Math.abs(ring - maxAverageReactionMs(level))).toBeLessThanOrEqual(5)
        expect(level).toMatchObject({ guardian: true, modifiers: { lives: MODIFIER_RULES.lives } })
      }
    }
    // Gardien III, de l'initiation au palier 6.
    expect(WORLDS.map((world) => neckOf(world)[14].modifiers?.ringMs)).toEqual([
      7110, 6270, 5310, 4600, 3230, 2200, 1490,
    ])
  })

  it('gardent des identifiants uniques, et la progression du palier 4 intacte', () => {
    expect(new Set(LEVELS.map((level) => level.id)).size).toBe(LEVELS.length)
    expect(LEVELS[0].id).toBe('t0-string-0')
    expect(LEVELS[WORLD_OFFSETS[WORLDS.indexOf(WORLD)]].id).toBe('string-0')
    expect(worldOfLevel(0)).toBe(INITIATION)
    expect(worldOfLevel(LEVELS.length - 1)).toBe(WORLDS[6])
    expect(LEVELS[bossLevelIndex(WORLDS[5])].id).toBe('t5-neck-1')
  })

  it('resserrent la cadence du boss en proportion de l’allure finale du monde, sans changer la course des notes', () => {
    expect(bossRulesFor(WORLD)).toBe(BOSS_RULES)
    const nightmares = bossRulesFor(WORLDS[6])
    expect(nightmares.intervalMs).toBe(938)
    expect(bossRulesFor(WORLDS[1]).intervalMs).toBe(3813)
    expect(bossRulesFor(INITIATION).intervalMs).toBe(4375)
    for (const world of WORLDS) {
      expect(bossRulesFor(world).travelMs).toBe(BOSS_RULES.travelMs)
      expect(bossRulesFor(world).bonus.travelMs).toBe(BOSS_RULES.bonus.travelMs)
    }
  })
})

describe('étape d’un niveau', () => {
  it('rend la page de l’écran du monde qui porte sa carte, dans chaque palier', () => {
    for (const [position, world] of WORLDS.entries()) {
      let levelIndex = WORLD_OFFSETS[position]
      world.stages.forEach((stage, stageIndex) => {
        for (let i = 0; i < stage.levels.length; i++) {
          expect(stageIndexOf(levelIndex++)).toBe(stageIndex)
        }
      })
    }
  })
})

describe('initiation', () => {
  it('précède le palier 1 : notes naturelles, noms qui s’estompent, boss sans héros', () => {
    expect(WORLDS[0]).toBe(INITIATION)
    expect(INITIATION).toMatchObject({
      id: 'cognitive-executioner',
      name: 'Cognitive Executioner',
      tier: 0,
      initiation: true,
      boss: { name: 'Cognitive Executioner' },
    })
    for (const { level } of worldLevels(INITIATION)) {
      expect(level).toMatchObject({ naturalsOnly: true, nameHints: true })
      expect(level.id.startsWith('t0-')).toBe(true)
    }
    // Les noms ne s'estompent que dans l'initiation.
    for (const world of WORLDS.slice(1)) {
      expect(worldLevels(world).some(({ level }) => level.nameHints)).toBe(false)
      expect(world.initiation).toBeUndefined()
    }
  })

  it('se nomme « Initiation » là où les autres mondes portent leur palier', () => {
    expect(tierLabel(INITIATION)).toBe('Initiation')
    expect(tierLabel(WORLD)).toBe('Palier 4 / 6')
  })
})
