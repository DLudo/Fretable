import { describe, expect, it } from 'vitest'

import { ORB_QUALITY_TIERS, VORTEX_ORB } from '../orb/orb.config'
import { ORB_FIELDS, orbAsCode, readOrbField, sanitizeOrb, writeOrbField } from '../orb/orb-store'
import { orbFragment } from '../orb/shaders'

const field = (key: string) => ORB_FIELDS.find((f) => f.key === key)!

describe("réglages de l'orbe", () => {
  it('partent de valeurs du code toutes dans leurs bornes', () => {
    for (const f of ORB_FIELDS) {
      const value = readOrbField(VORTEX_ORB, f)
      expect(value, f.key).toBeGreaterThanOrEqual(f.min)
      expect(value, f.key).toBeLessThanOrEqual(f.max)
    }
  })

  it('écrivent une valeur bornée sans toucher au reste', () => {
    const next = writeOrbField(VORTEX_ORB, field('twist'), 99)
    expect(next.vortex.twist).toBe(12)
    expect(next.vortex.spin).toBe(VORTEX_ORB.vortex.spin)
    expect(VORTEX_ORB.vortex.twist).not.toBe(12)
  })

  it('arrondissent les réglages entiers', () => {
    expect(writeOrbField(VORTEX_ORB, field('arms'), 3.6).vortex.arms).toBe(4)
    expect(writeOrbField(VORTEX_ORB, field('count'), 12.4).particles.count).toBe(12)
  })

  it('écartent ce qui est stocké de travers', () => {
    const t = sanitizeOrb({
      vortex: { twist: 'x', warp: 0.9, rim: Infinity },
      particles: { count: -5 },
      colors: { deep: 'url(evil);}', light: '#ffffff' },
    })
    expect(t.vortex.twist).toBe(VORTEX_ORB.vortex.twist)
    expect(t.vortex.warp).toBe(0.9)
    expect(t.vortex.rim).toBe(VORTEX_ORB.vortex.rim)
    expect(t.particles.count).toBe(0)
    expect(t.colors.deep).toBe(VORTEX_ORB.colors.deep)
    expect(t.colors.light).toBe('#ffffff')
    expect(t.motion).toEqual(VORTEX_ORB.motion)
  })

  it('se recopient pour le code', () => {
    const code = orbAsCode(VORTEX_ORB)
    expect(code).toMatch(/^export const VORTEX_ORB: VortexOrbConfig = \{/)
    expect(code).toContain("deep: 'var(--boss-violet-glow)'")
  })
})

describe("paliers de qualité de l'orbe", () => {
  it('allègent le rendu du plus fin au plus économe', () => {
    const { high, balanced, low } = ORB_QUALITY_TIERS
    expect(high.dpr).toBeGreaterThan(balanced.dpr)
    expect(balanced.dpr).toBeGreaterThan(low.dpr)
    expect(high.octaves).toBeGreaterThan(low.octaves)
    expect(low.particleShare).toBeLessThan(high.particleShare)
  })

  it('compilent un shader à la mesure du palier', () => {
    expect(orbFragment(3, true)).toContain('#define OCTAVES 3')
    expect(orbFragment(3, true)).toContain('#define WARP 1')
    expect(orbFragment(1, false)).toContain('#define OCTAVES 1')
    expect(orbFragment(1, false)).not.toContain('#define WARP')
    expect(orbFragment(9, false)).toContain('#define OCTAVES 4')
  })
})
