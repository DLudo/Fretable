import { describe, expect, it } from 'vitest'

import { impactQuality } from '../impact/engine'
import { HIT_TIERS, hitTier, hitTierRank } from '../impact/tiers'

describe('hitTier', () => {
  it('gradue selon le barème : critique, rapide, correct, lent', () => {
    expect(hitTier(320)).toBe('surge')
    expect(hitTier(500)).toBe('surge')
    expect(hitTier(501)).toBe('nova')
    expect(hitTier(999)).toBe('nova')
    expect(hitTier(1000)).toBe('slash')
    expect(hitTier(2999)).toBe('slash')
    expect(hitTier(3000)).toBe('spark')
    expect(hitTier(12_000)).toBe('spark')
  })

  it('ne joue rien sans temps de réaction', () => {
    expect(hitTier(null)).toBeNull()
    expect(hitTier(Number.NaN)).toBeNull()
  })

  it('suit les jugements du boss (parfait, très bien, bien)', () => {
    expect(hitTier(400)).toBe('surge')
    expect(hitTier(900)).toBe('nova')
    expect(hitTier(1800)).toBe('slash')
  })

  it('range les paliers du plus sobre au plus spectaculaire', () => {
    expect(HIT_TIERS.map(hitTierRank)).toEqual([0, 1, 2, 3])
    const ranks = [8000, 2000, 700, 300].map((ms) => hitTierRank(hitTier(ms)!))
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
  })
})

describe('impactQuality', () => {
  it('allège les machines modestes', () => {
    expect(impactQuality({ hardwareConcurrency: 2 })).toBe('low')
    expect(impactQuality({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe('low')
    expect(impactQuality({ hardwareConcurrency: 4 })).toBe('balanced')
    expect(impactQuality({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe('high')
    expect(impactQuality({ hardwareConcurrency: 8 })).toBe('high')
  })
})
