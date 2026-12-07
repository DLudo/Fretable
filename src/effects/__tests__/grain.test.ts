import { describe, expect, it } from 'vitest'

import { DEFAULT_GRAIN, sanitizeGrain } from '../grain'

describe('grain', () => {
  it('garde des réglages valides', () => {
    expect(sanitizeGrain({ scope: 'screen', intensity: 0.5, size: 2, fps: 12 })).toEqual({
      scope: 'screen',
      intensity: 0.5,
      size: 2,
      fps: 12,
    })
  })

  it('écarte ou borne ce qui est stocké de travers', () => {
    expect(sanitizeGrain({ scope: 'partout', intensity: 4, size: 0, fps: 12.6 })).toEqual({
      scope: DEFAULT_GRAIN.scope,
      intensity: 1,
      size: 0.25,
      fps: 13,
    })
    expect(sanitizeGrain(null)).toEqual(DEFAULT_GRAIN)
  })
})
