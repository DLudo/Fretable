import { describe, expect, it } from 'vitest'

import { GAME_FEEL, MODIFIER_RULES } from '@/game/config'
import {
  FULL_NECK_LEVEL,
  LEVELS,
  maxAverageReactionMs,
  notesForPace,
  WORLD,
  WORLD_LEVELS,
} from '@/game/levels/levels'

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

describe('monde Nails Butcher', () => {
  it('est un palier intermédiaire : 4,65 s de réaction moyenne', () => {
    expect(WORLD).toMatchObject({ tier: 4, tiers: 8, targetReactionMs: 4650 })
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
      // Au métronome, la partie compte ses mesures : ses notes, plus une marge.
      const metronome = level.modifiers?.metronome
      if (metronome) {
        expect(level.durationMs).toBe(
          (level.targetCount + MODIFIER_RULES.metronomeSlack) * metronome.intervalMs,
        )
        expect(Math.abs(level.durationMs - 120_000)).toBeLessThan(metronome.intervalMs)
      } else expect(level.durationMs).toBe(120_000)
    }
    // L'allure monte en dents de scie : un répit suit chaque gardien.
    expect(neck.map(({ level }) => level.targetCount)).toEqual([
      24, 24, 26, 26, 27, 26, 27, 29, 29, 30, 29, 19, 30, 32, 22,
    ])
    expect(neck[14].level.modifiers?.metronome?.windowMs).toBe(
      3200 * MODIFIER_RULES.metronomeWindow,
    )
    expect(WORLD.boss).toMatchObject({ name: 'Nails Butcher', stage: 'Abomination' })
  })

  it('clôt chaque acte de cinq parties par un gardien, le plus rapide de l’acte', () => {
    const neck = WORLD.stages[2].levels.map(({ level }) => level)
    expect(neck.flatMap((level, i) => (level.guardian ? [i + 1] : []))).toEqual([5, 10, 15])
    expect(neck.map((level) => level.title).filter((title) => title.startsWith('Gardien'))).toEqual(
      ['Gardien I · 5/15', 'Gardien II · 10/15', 'Gardien III · 15/15'],
    )
    // Allure d'une partie : la réaction moyenne qui la gagne tout juste, ou, au
    // métronome, celle d'où se déduit sa fenêtre.
    const pace = (level: (typeof neck)[number]) => {
      const metronome = level.modifiers?.metronome
      return metronome
        ? metronome.windowMs / MODIFIER_RULES.metronomeWindow
        : maxAverageReactionMs(level)
    }
    for (const act of [0, 5, 10]) {
      const paces = neck.slice(act, act + 5).map(pace)
      expect(paces[4]).toBe(Math.min(...paces))
    }
    expect(LEVELS.filter((level) => level.guardian)).toHaveLength(3)
  })

  it('range ses niveaux dans l’ordre du déblocage, chacun sous un identifiant unique', () => {
    expect(LEVELS).toHaveLength(WORLD_LEVELS.length)
    expect(new Set(LEVELS.map((level) => level.id)).size).toBe(LEVELS.length)
    expect(LEVELS.map((level) => level.id).slice(0, 7)).toEqual([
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
