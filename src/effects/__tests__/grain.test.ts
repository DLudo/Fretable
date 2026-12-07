import { describe, expect, it } from 'vitest'

import { DEFAULT_GRAIN, sanitizeGrain, whiteMask } from '../grain'

describe('grain', () => {
  it('garde des réglages valides', () => {
    const valid = {
      scope: 'screen',
      intensity: 0.5,
      size: 2,
      fps: 12,
      whiteThreshold: 0.6,
      feather: 0.2,
    }
    expect(sanitizeGrain(valid)).toEqual(valid)
  })

  it('écarte ou borne ce qui est stocké de travers', () => {
    expect(sanitizeGrain({ scope: 'partout', intensity: 4, size: 0, fps: 12.6 })).toEqual({
      scope: DEFAULT_GRAIN.scope,
      intensity: 1,
      size: 0.25,
      fps: 13,
      whiteThreshold: DEFAULT_GRAIN.whiteThreshold,
      feather: DEFAULT_GRAIN.feather,
    })
    expect(sanitizeGrain({ whiteThreshold: 0, feather: 3 })).toMatchObject({
      whiteThreshold: 0.2,
      feather: 0.5,
    })
    expect(sanitizeGrain(null)).toEqual(DEFAULT_GRAIN)
  })

  it('efface le grain sur les blancs, avec un fondu autour du seuil', () => {
    expect(whiteMask(0.4, 0.75, 0.15)).toBe(1)
    expect(whiteMask(0.95, 0.75, 0.15)).toBe(0)
    expect(whiteMask(0.75, 0.75, 0.15)).toBeCloseTo(0.5)
    expect(whiteMask(0.7, 0.75, 0.15)).toBeGreaterThan(whiteMask(0.8, 0.75, 0.15))
    expect(whiteMask(0.76, 0.75, 0)).toBe(0)
    expect(whiteMask(1, 1, 0.2)).toBe(1)
  })
})
