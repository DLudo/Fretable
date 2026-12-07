import { describe, expect, it } from 'vitest'

import {
  AURA_FIELDS,
  DEFAULT_AURA_TUNING,
  readField,
  sanitizeAuraTuning,
  writeField,
} from '../ambient/aura-store'
import { COMBO_AURA } from '../ambient/combo-aura.config'

const field = (key: string, index?: 0 | 1) =>
  AURA_FIELDS.find((f) => f.key === key && f.index === index)!

describe("réglages de l'aura", () => {
  it('lisent les valeurs du code par défaut', () => {
    for (const f of AURA_FIELDS) {
      const value = readField(DEFAULT_AURA_TUNING.combo, f)
      expect(value).toBeGreaterThanOrEqual(f.min)
      expect(value).toBeLessThanOrEqual(f.max)
    }
  })

  it('écrivent une valeur bornée sans toucher au reste', () => {
    const before = COMBO_AURA.glow.blurPx
    const next = writeField(COMBO_AURA, field('blurPx'), 999)
    expect(next.glow.blurPx).toBe(60)
    expect(next.glow.passes).toBe(COMBO_AURA.glow.passes)
    expect(COMBO_AURA.glow.blurPx).toBe(before)
  })

  it('gardent les bornes [min, max] ordonnées', () => {
    const next = writeField(COMBO_AURA, field('lifeMs', 0), 3000)
    expect(next.particles.lifeMs).toEqual([3000, 3000])
  })

  it('écartent ce qui est stocké de travers', () => {
    const t = sanitizeAuraTuning({
      combo: { glow: { blurPx: 'x', passes: 4 }, colors: { glow: 'url(evil);}', rim: '#ff0000' } },
    })
    expect(t.combo.glow.blurPx).toBe(COMBO_AURA.glow.blurPx)
    expect(t.combo.glow.passes).toBe(4)
    expect(t.combo.colors.glow).toBe(COMBO_AURA.colors.glow)
    expect(t.combo.colors.rim).toBe('#ff0000')
    expect(t.fire).toEqual(DEFAULT_AURA_TUNING.fire)
  })
})

describe('braises', () => {
  it('sont réglables et bornées', () => {
    const t = sanitizeAuraTuning({ fire: { particles: { turbulence: 9999, flicker: -1 } } })
    expect(t.fire.particles.turbulence).toBe(600)
    expect(t.fire.particles.flicker).toBe(0)
    expect(t.fire.particles.cooling).toBe(DEFAULT_AURA_TUNING.fire.particles.cooling)
  })
})
