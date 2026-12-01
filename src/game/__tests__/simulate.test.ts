import { describe, expect, it } from 'vitest'

import { getLevel } from '@/game/levels/levels'
import { PLAYER_PROFILES, simulateClassicGame } from '@/game/sim/simulate'

describe('partie simulée', () => {
  it('est reproductible : même graine, même partie', () => {
    const first = simulateClassicGame(PLAYER_PROFILES.average, 42)
    const again = simulateClassicGame(PLAYER_PROFILES.average, 42)
    expect(again.score).toBe(first.score)
    expect(again.results).toEqual(first.results)
  })

  it('va à son terme : un joueur moyen trouve toutes ses notes, triades comprises', () => {
    const state = simulateClassicGame(PLAYER_PROFILES.average, 7)
    expect(state.phase).toBe('won')
    expect(state.correctCount).toBe(getLevel(0).targetCount)
    expect(state.score).toBeGreaterThan(0)
  })

  it('peut se perdre : un joueur trop lent manque de temps', () => {
    const slow = { name: 'lent', medianMs: 8000, sigma: 0.2, accuracy: 0.6 }
    expect(simulateClassicGame(slow, 3).phase).toBe('lost')
  })

  it('classe les profils : plus le joueur est vif et sûr, plus il marque', () => {
    const mean = (profile: (typeof PLAYER_PROFILES)[keyof typeof PLAYER_PROFILES]) =>
      Array.from({ length: 50 }, (_, i) => simulateClassicGame(profile, i + 1).score).reduce(
        (sum, score) => sum + score,
        0,
      ) / 50
    const { average, good, expert } = PLAYER_PROFILES
    expect(mean(average)).toBeLessThan(mean(good))
    expect(mean(good)).toBeLessThan(mean(expert))
  })
})
