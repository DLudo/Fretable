import { describe, expect, it } from 'vitest'

import { levelRules } from '@/components/game/level-rules'
import { coinReward } from '@/game/coins'
import { COMBO_RULES, GUARDIAN_RULES } from '@/game/config'
import { retainedScore } from '@/game/engine/rating'
import { gameReducer } from '@/game/engine/reducer'
import { comboTier } from '@/game/engine/selectors'
import type { Challenge, GameState } from '@/game/engine/types'
import { LEVELS } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import {
  EMPTY_PROGRESS,
  guardianBeaten,
  recordBossWin,
  recordWin,
  bossBeaten,
} from '@/game/progress'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'

import { TEST_LEVEL, testState } from './fixtures'

const note = (id: number): Challenge => {
  const fret = (id % 12) + 1
  return { id, stringIndex: 2, fret, pc: pitchClassAt(STANDARD_TUNING, 2, fret) }
}

/** Partie scriptée : chaque note reçoit sa réponse 800 ms après son apparition (rapide). */
function play(answers: readonly boolean[], guardian: boolean): GameState[] {
  let t = 1000
  const level = { ...TEST_LEVEL, targetCount: 40, ...(guardian ? { guardian } : {}) }
  // `start` repart du niveau du jeu : le niveau d'essai se pose après.
  let s: GameState = gameReducer(testState(), { type: 'start', now: t, challenge: note(1) })
  s = { ...s, level }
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

describe('gardien : combo en feu', () => {
  const streak = GUARDIAN_RULES.fire.streak

  it('s’enflamme comme celui du boss : après la série, les notes suivantes valent le triple', () => {
    const states = play(
      Array.from({ length: streak + 2 }, () => true),
      true,
    )
    // Le combo s'allume à la 3e réponse rapide : les suivantes valent double.
    expect(states[3].lastResult?.multiplier).toBe(COMBO_RULES.multiplier)
    // La note qui atteint la série n'en profite pas encore…
    expect(states[streak - 1].lastResult?.multiplier).toBe(COMBO_RULES.multiplier)
    expect(comboTier(states[streak - 1])).toBe('fire')
    // … la suivante vaut le triple.
    expect(states[streak].lastResult).toMatchObject({
      multiplier: GUARDIAN_RULES.fire.multiplier,
      fire: true,
    })
    expect(GUARDIAN_RULES.fire).toEqual({ streak: 10, multiplier: 3 })
  })

  it('s’éteint à la première erreur, et le combo redevient bleu', () => {
    const states = play([...Array.from({ length: streak + 1 }, () => true), false, true], true)
    expect(states[streak].lastResult?.fire).toBe(true)
    const [missed, after] = states.slice(streak + 1)
    expect(missed.lastResult?.points).toBe(0)
    expect(comboTier(missed)).toBe('combo')
    expect(after.lastResult?.multiplier).toBe(COMBO_RULES.multiplier)
    expect(after.lastResult?.fire).toBeUndefined()
  })

  it('n’existe que sur les gardiens', () => {
    const states = play(
      Array.from({ length: streak + 3 }, () => true),
      false,
    )
    expect(states.every((s) => (s.lastResult?.multiplier ?? 1) <= COMBO_RULES.multiplier)).toBe(
      true,
    )
    expect(comboTier(states.at(-1)!)).toBe('combo')
  })

  it('reste hors des étoiles : la notation n’en retient que le double', () => {
    const states = play(
      Array.from({ length: streak + 2 }, () => true),
      true,
    )
    const last = states.at(-1)!
    const fired = last.results.filter((r) => r.fire)
    expect(fired.length).toBeGreaterThan(0)
    const extra = fired.reduce(
      (sum, r) =>
        sum + r.points - (r.points * COMBO_RULES.multiplier) / GUARDIAN_RULES.fire.multiplier,
      0,
    )
    expect(retainedScore(last.results)).toBe(last.score - extra)
  })
})

describe('gardien : prime de victoire', () => {
  it('ajoute 5 000 pièces au reçu de la partie', () => {
    expect(GUARDIAN_RULES.bonusCoins).toBe(5000)
    const reward = coinReward({ score: 30_000, stars: 2, guardian: GUARDIAN_RULES.bonusCoins })
    expect(reward).toMatchObject({ fromScore: 3000, completion: 300, guardian: 5000, total: 8300 })
    expect(coinReward({ score: 30_000, stars: 2 })).not.toHaveProperty('guardian')
  })
})

describe('gardien ou boss rejoué : butin déjà remporté', () => {
  const guardian = LEVELS.find((level) => level.guardian)!
  const ordinary = LEVELS.find((level) => !level.guardian)!

  it('ne verse plus que les pièces du score, sans prime d’étoiles ni de gardien', () => {
    const reward = coinReward({
      score: 30_000,
      stars: 3,
      guardian: GUARDIAN_RULES.bonusCoins,
      claimed: true,
    })
    expect(reward).toEqual({ fromScore: 3000, completion: 0, stars: 0, claimed: true, total: 3000 })
  })

  it('garde le multiplicateur et la part de l’initiation sur le score', () => {
    expect(coinReward({ score: 30_000, stars: 3, multiplier: 2, claimed: true })).toMatchObject({
      fromScore: 6000,
      completion: 0,
      total: 6000,
    })
    expect(coinReward({ score: 30_000, stars: 3, share: 0.5, claimed: true })).toMatchObject({
      fromScore: 1500,
      completion: 0,
      share: 0.5,
      total: 1500,
    })
  })

  it('ne touche pas aux autres parties', () => {
    expect(coinReward({ score: 30_000, stars: 3 })).not.toHaveProperty('claimed')
    expect(coinReward({ score: 30_000, stars: 3, claimed: false }).total).toBe(3700)
  })

  it('reconnaît un gardien déjà vaincu, et lui seul', () => {
    expect(guardianBeaten(EMPTY_PROGRESS, guardian, 0)).toBe(false)
    expect(guardianBeaten(recordWin(EMPTY_PROGRESS, guardian.id, 0, 1), guardian, 0)).toBe(true)
    expect(guardianBeaten(recordWin(EMPTY_PROGRESS, ordinary.id, 0, 3), ordinary, 0)).toBe(false)
  })

  it('reconnaît un boss déjà vaincu, palier par palier', () => {
    const progress = recordBossWin(EMPTY_PROGRESS, 3, 2)
    expect(bossBeaten(progress, 3)).toBe(true)
    expect(bossBeaten(progress, 4)).toBe(false)
  })

  it('l’annonce avant la partie, à la place de la prime de première victoire', () => {
    const first = levelRules(guardian)
    expect(first.map((rule) => rule.id)).not.toContain('looted')
    expect(first[0].text).toContain('première victoire')
    const looted = levelRules(guardian, { looted: true })
    expect(looted.map((rule) => rule.id).slice(0, 2)).toEqual(['guardian', 'looted'])
    expect(looted[0].text).not.toContain('première victoire')
  })
})
