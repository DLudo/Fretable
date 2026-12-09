import { describe, expect, it } from 'vitest'

import {
  ORB_MAX_FLYING,
  ORB_MAX_PARTICLES,
  ORB_QUALITY_TIERS,
  orbBurstExtent,
  VORTEX_ORB,
} from '../orb/orb.config'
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
    expect(next.vortex.twist).toBe(10)
    expect(next.vortex.spin).toBe(VORTEX_ORB.vortex.spin)
    expect(VORTEX_ORB.vortex.twist).not.toBe(10)
  })

  it('arrondissent les réglages entiers', () => {
    expect(writeOrbField(VORTEX_ORB, field('tilt'), 30.6).vortex.tilt).toBe(31)
    expect(writeOrbField(VORTEX_ORB, field('count'), 12.4).particles.count).toBe(12)
  })

  it('écartent ce qui est stocké de travers', () => {
    const t = sanitizeOrb({
      vortex: { twist: 'x', turbulence: 0.9, rim: Infinity },
      particles: { count: -5 },
      colors: { deep: 'url(evil);}', light: '#ffffff' },
    })
    expect(t.vortex.twist).toBe(VORTEX_ORB.vortex.twist)
    expect(t.vortex.turbulence).toBe(0.9)
    expect(t.vortex.rim).toBe(VORTEX_ORB.vortex.rim)
    expect(t.particles.count).toBe(0)
    expect(t.colors.deep).toBe(VORTEX_ORB.colors.deep)
    expect(t.colors.light).toBe('#ffffff')
    expect(t.motion).toEqual(VORTEX_ORB.motion)
  })

  it("gardent les réglages d'avant l'explosion, qui prend ceux du code", () => {
    const t = sanitizeOrb({ vortex: { twist: 4.2 }, motion: { appearMs: 600, vanishMs: 300 } })
    expect(t.vortex.twist).toBe(4.2)
    expect(t.motion).toEqual({ appearMs: 600 })
    expect(t.burst).toEqual(VORTEX_ORB.burst)
  })

  it("laissent toujours de la place aux étincelles de l'explosion", () => {
    const sparks = ORB_FIELDS.find((f) => f.group === 'burst' && f.key === 'sparks')!
    const count = field('count')
    expect(count.max).toBe(ORB_MAX_FLYING)
    expect(count.max + sparks.max).toBeLessThanOrEqual(ORB_MAX_PARTICLES)
  })

  it("donnent au canvas de quoi loger l'explosion entière", () => {
    const reach = ORB_FIELDS.find((f) => f.key === 'reach')!
    // Le canvas couvre au moins l'orbe au repos, et dépasse l'onde de choc (portée × 1,12).
    expect(orbBurstExtent({ ...VORTEX_ORB.burst, reach: reach.min })).toBeGreaterThanOrEqual(1.25)
    for (const value of [reach.min, VORTEX_ORB.burst.reach, reach.max]) {
      expect(orbBurstExtent({ ...VORTEX_ORB.burst, reach: value })).toBeGreaterThan(
        value * 1.12 + 0.2,
      )
    }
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
    expect(high.steps).toBeGreaterThan(balanced.steps)
    expect(balanced.steps).toBeGreaterThan(low.steps)
    expect(high.octaves).toBeGreaterThan(low.octaves)
    expect(low.particleShare).toBeLessThan(high.particleShare)
  })

  it('compilent un shader à la mesure du palier', () => {
    const shader = orbFragment(10, 3, 2)
    expect(shader).toContain('#define STEPS 10')
    expect(shader).toContain('#define OCTAVES 3')
    expect(shader).toContain('#define WARP_OCTAVES 2')
    // Bornes : jamais de boucle vide ni démesurée.
    expect(orbFragment(99, 9, 0)).toContain('#define STEPS 16')
    expect(orbFragment(99, 9, 0)).toContain('#define OCTAVES 4')
    expect(orbFragment(99, 9, 0)).toContain('#define WARP_OCTAVES 1')
  })
})
