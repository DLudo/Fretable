import { describe, expect, it } from 'vitest'

import { createTapBurst } from '@/lib/tap-burst'

describe('rafale de clics', () => {
  it('se déclenche au troisième clic rapproché, puis repart de zéro', () => {
    const burst = createTapBurst(3, 400)
    expect([0, 200, 400].map((t) => burst.tap(t))).toEqual([false, false, true])
    expect([600, 800].map((t) => burst.tap(t))).toEqual([false, false])
    expect(burst.tap(1000)).toBe(true)
  })

  it('recommence quand les clics sont trop espacés', () => {
    const burst = createTapBurst(3, 400)
    expect([0, 300, 1000, 1300].map((t) => burst.tap(t))).toEqual([false, false, false, false])
    expect(burst.tap(1600)).toBe(true)
  })
})
