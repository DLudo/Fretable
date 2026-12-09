import { describe, expect, it } from 'vitest'

import { GUARDIAN_RULES, ITEM_RULES } from '@/game/config'
import { gameReducer } from '@/game/engine/reducer'
import { comboTier } from '@/game/engine/selectors'
import { NO_PERKS, type Challenge, type GameState, type Perks } from '@/game/engine/types'
import { CONSUMABLES } from '@/game/items'
import type { PitchClass } from '@/game/music/notes'
import { simulateClassicGame, PLAYER_PROFILES } from '@/game/sim/simulate'
import { levelIndexOf } from '@/game/levels/levels'

import { TEST_LEVEL, testState } from './fixtures'

const note = (id: number): Challenge => ({ id, stringIndex: 0, fret: 1, pc: 5 })

/**
 * Partie scriptée : chaque note reçoit sa réponse 800 ms après son apparition
 * (rapide), juste ou fausse selon `answers`.
 */
function play(answers: readonly boolean[], perks: Partial<Perks>, guardian = false): GameState[] {
  let t = 1000
  let s: GameState = gameReducer(
    {
      ...testState(),
      level: { ...TEST_LEVEL, targetCount: 60, ...(guardian ? { guardian } : {}) },
    },
    { type: 'start', now: t, challenge: note(1), perks: { ...NO_PERKS, ...perks } },
  )
  const states: GameState[] = []
  answers.forEach((correct, i) => {
    t += 800
    const pc = (correct ? s.challenge!.pc : (s.challenge!.pc + 1) % 12) as PitchClass
    s = gameReducer(s, { type: 'guess', pc, now: t })
    states.push(s)
    t += 400
    s = gameReducer(s, { type: 'next', challenge: note(i + 2), now: t })
  })
  return states
}

describe('nouveaux consommables : catalogue', () => {
  it('cordes neuves, bière et pédale d’écho, à leurs prix', () => {
    const price = (id: string) => CONSUMABLES.find((item) => item.id === id)?.price
    expect(price('strings')).toBe(15_000)
    expect(price('beer')).toBe(15_000)
    expect(price('echo')).toBe(10_000)
    expect(ITEM_RULES.strings.revealMs).toBe(5000)
    expect(ITEM_RULES.beer.triadChanceMultiplier).toBe(2)
  })
})

describe('pédale d’écho', () => {
  it('sans elle, une erreur remet à zéro le compte des réponses rapides', () => {
    const states = play([true, true, false, true], {})
    expect(states[2].fastStreak).toBe(0)
    expect(states[3].combo).toBeNull()
  })

  it('avec elle, une erreur isolée laisse le combo s’allumer', () => {
    const states = play([true, true, false, true], { echo: true })
    expect(states[2]).toMatchObject({ fastStreak: 2, echoHeld: true, streak: 0 })
    expect(states[3].combo).not.toBeNull()
    expect(states[3].echoHeld).toBe(false)
  })

  it('deux erreurs d’affilée brisent l’élan', () => {
    const states = play([true, true, false, false, true], { echo: true })
    expect(states[3]).toMatchObject({ fastStreak: 0, echoHeld: false })
    expect(states[4].combo).toBeNull()
  })

  it('garde le feu d’un gardien après une erreur isolée, et la série max reste honnête', () => {
    const streak = GUARDIAN_RULES.fire.streak
    const answers = [...Array.from({ length: streak + 1 }, () => true), false, true]
    const withEcho = play(answers, { echo: true }, true)
    const missed = withEcho[streak + 1]
    expect(comboTier(missed)).toBe('fire')
    expect(withEcho[streak + 2].lastResult?.fire).toBe(true)
    expect(withEcho.at(-1)!.bestStreak).toBe(streak + 1)
    const without = play(answers, {}, true)
    expect(comboTier(without[streak + 1])).toBe('combo')
  })
})

describe('bière', () => {
  it('fait surgir davantage de triades sur des parties simulées', () => {
    const neck = levelIndexOf('neck-1')
    const triads = (triadChance: number) => {
      let total = 0
      for (let seed = 1; seed <= 60; seed++) {
        total += simulateClassicGame(PLAYER_PROFILES.good, seed, neck, undefined, {
          ...NO_PERKS,
          triadChance,
        }).triadsStarted
      }
      return total
    }
    expect(triads(2)).toBeGreaterThan(triads(1) * 1.3)
  })
})
