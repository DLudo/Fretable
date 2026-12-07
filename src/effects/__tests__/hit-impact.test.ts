import { describe, expect, it } from 'vitest'

import { DEFAULT_IMPACT_TUNING, resolveVariant } from '../impact/config'
import { impactDurationMs, impactQuality } from '../impact/engine'
import { pickVariant, sanitizeTuning } from '../impact/store'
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
  })
})

describe('variations', () => {
  it('offrent trois variations distinctes par palier', () => {
    for (const tier of HIT_TIERS) {
      const variants = [0, 1, 2].map((i) => resolveVariant(DEFAULT_IMPACT_TUNING[tier], i))
      const shapes = variants.map(
        (v) => `${v.lineLength}|${v.ringSize}|${v.spread}|${v.rays}|${v.twist}`,
      )
      expect(new Set(shapes).size).toBe(3)
    }
  })

  it('restent fidèles au palier au degré 1 : écarts modérés, mêmes couleurs', () => {
    for (const tier of HIT_TIERS) {
      const base = { ...DEFAULT_IMPACT_TUNING[tier], variance: 1 }
      for (const i of [0, 1, 2]) {
        const v = resolveVariant(base, i)
        expect(v.color).toBe(base.color)
        expect(v.lineLength / base.lineLength).toBeGreaterThan(0.7)
        expect(v.lineLength / base.lineLength).toBeLessThan(1.35)
        expect(v.ringSize / base.ringSize).toBeGreaterThan(0.7)
        expect(v.ringSize / base.ringSize).toBeLessThan(1.35)
      }
    }
  })

  it('suivent le degré de variation : identiques à 0, plus écartées au-delà de 1', () => {
    for (const tier of HIT_TIERS) {
      const base = DEFAULT_IMPACT_TUNING[tier]
      const shape = (variance: number, i: number) => {
        const v = resolveVariant({ ...base, variance }, i)
        return {
          line: v.lineLength,
          ring: v.ringSize,
          spread: v.spread,
          rays: v.rays,
          twist: v.twist,
        }
      }
      expect(shape(0, 1)).toEqual(shape(0, 0))
      expect(shape(0, 2)).toEqual(shape(0, 0))
      expect(shape(0, 1).ring).toBe(base.ringSize)
      const gap = (variance: number) => {
        const [a, b] = [shape(variance, 1), shape(variance, 2)]
        return (
          Math.abs(Math.log(a.line / b.line)) +
          Math.abs(Math.log(a.ring / b.ring)) +
          Math.abs(Math.log(a.spread / b.spread)) +
          Math.abs(a.rays - b.rays) +
          Math.abs(a.twist - b.twist)
        )
      }
      expect(gap(5)).toBeGreaterThan(gap(1))
      const wild = resolveVariant({ ...base, variance: 10 }, 1)
      expect(wild.ringSize / base.ringSize).toBeLessThanOrEqual(4)
      expect(wild.ringSize / base.ringSize).toBeGreaterThanOrEqual(0.2)
      expect(wild.rays).toBeGreaterThanOrEqual(1)
    }
  })

  it('ne répètent jamais deux fois de suite la même variation', () => {
    let previous = -1
    for (let seed = 0; seed < 200; seed++) {
      const v = pickVariant('nova', (seed * 2654435761) >>> 0, null)
      expect(v).not.toBe(previous)
      expect([0, 1, 2]).toContain(v)
      previous = v
    }
  })

  it('obéissent à la variation imposée par le lab', () => {
    expect(pickVariant('surge', 5, 2)).toBe(2)
  })
})

describe('réglages', () => {
  it('ramènent les valeurs stockées dans leurs bornes', () => {
    const t = sanitizeTuning({
      surge: { speed: 99, color: 'rouge', rays: -3, variants: [{ twist: 400 }] },
    })
    expect(t.surge.speed).toBe(3)
    expect(t.surge.color).toBe(DEFAULT_IMPACT_TUNING.surge.color)
    expect(t.surge.rays).toBe(1)
    expect(t.surge.variants[0].twist).toBe(45)
    expect(t.nova).toEqual(DEFAULT_IMPACT_TUNING.nova)
  })

  it('accélèrent ou ralentissent la durée avec la vitesse', () => {
    expect(impactDurationMs('surge', { speed: 2 })).toBe(440)
    expect(impactDurationMs('spark', { speed: 0.5 })).toBe(840)
  })
})

describe('impactQuality', () => {
  it('allège les machines modestes', () => {
    expect(impactQuality({ hardwareConcurrency: 2 })).toBe('low')
    expect(impactQuality({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe('low')
    expect(impactQuality({ hardwareConcurrency: 4 })).toBe('balanced')
    expect(impactQuality({ hardwareConcurrency: 8 })).toBe('high')
  })
})

describe('easing', () => {
  it('fait grandir la nova dorée jusqu’au bout de son fondu', () => {
    expect(DEFAULT_IMPACT_TUNING.nova.growthSpan).toBe(1)
  })

  it('garde une courbe connue, même stockée de travers', () => {
    expect(sanitizeTuning({ nova: { ease: 'bounce' } }).nova.ease).toBe(
      DEFAULT_IMPACT_TUNING.nova.ease,
    )
    expect(sanitizeTuning({ nova: { ease: 'outBack', growthSpan: 7 } }).nova).toMatchObject({
      ease: 'outBack',
      growthSpan: 1,
    })
  })

  it('part de 0 et arrive à 1 pour chaque courbe', async () => {
    const { EASINGS } = await import('../impact/engine')
    for (const curve of Object.values(EASINGS)) {
      expect(curve(0, 1.6)).toBeCloseTo(0)
      expect(curve(1, 1.6)).toBeCloseTo(1)
    }
  })
})

describe('flou de mouvement', () => {
  it('est réglable par palier et borné', () => {
    for (const tier of HIT_TIERS)
      expect(DEFAULT_IMPACT_TUNING[tier].motionBlur).toBeGreaterThanOrEqual(0)
    expect(sanitizeTuning({ surge: { motionBlur: 9 } }).surge.motionBlur).toBe(3)
    expect(sanitizeTuning({ surge: { motionBlur: -1 } }).surge.motionBlur).toBe(0)
  })
})
