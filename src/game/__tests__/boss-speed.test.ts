import { describe, expect, it } from 'vitest'

import {
  BOSS_SPEED,
  bossRulesFor,
  bossSpeedFromRatio,
  bossSpeedToRatio,
  clampBossSpeed,
  nudgeBossSpeed,
  parseBossSpeed,
} from '@/game/boss'
import { BOSS_RULES } from '@/game/config'
import { WORLD, WORLDS } from '@/game/levels/levels'

describe('vitesse des notes du boss', () => {
  it("laisse l'allure du monde intacte à 100 %", () => {
    expect(bossRulesFor(WORLD, BOSS_SPEED.default)).toBe(BOSS_RULES)
  })

  it('ne règle que la course des notes : cadence, tenues et fenêtres restent', () => {
    const slow = bossRulesFor(WORLD, 25)
    expect(slow.travelMs).toBe(BOSS_RULES.travelMs * 4)
    expect(slow.bonus.travelMs).toBe(BOSS_RULES.bonus.travelMs * 4)
    expect(slow.intervalMs).toBe(BOSS_RULES.intervalMs)
    expect(slow.hold.durationMs).toBe(BOSS_RULES.hold.durationMs)
    expect(slow.windows).toEqual(BOSS_RULES.windows)
    const fast = bossRulesFor(WORLD, 600)
    expect(fast.travelMs).toBe(BOSS_RULES.travelMs / 6)
    expect(fast.intervalMs).toBe(BOSS_RULES.intervalMs)
  })

  it('donne la même course à tous les paliers, pour une même vitesse', () => {
    for (const world of WORLDS) {
      expect(bossRulesFor(world, 50).travelMs).toBe(BOSS_RULES.travelMs * 2)
      expect(bossRulesFor(world, 200).bonus.travelMs).toBe(BOSS_RULES.bonus.travelMs / 2)
    }
  })

  it("garde l'allure d'origine au centre du curseur", () => {
    expect(bossSpeedToRatio(BOSS_SPEED.min)).toBe(0)
    expect(bossSpeedToRatio(BOSS_SPEED.default)).toBe(0.5)
    expect(bossSpeedToRatio(BOSS_SPEED.max)).toBe(1)
    expect(bossSpeedFromRatio(0.5)).toBe(BOSS_SPEED.default)
    expect(bossSpeedFromRatio(0)).toBe(BOSS_SPEED.min)
    expect(bossSpeedFromRatio(1)).toBe(BOSS_SPEED.max)
    expect(bossSpeedFromRatio(0.75)).toBe(350)
    expect(nudgeBossSpeed(100, 1)).toBe(125)
    expect(nudgeBossSpeed(125, -1)).toBe(100)
    expect(nudgeBossSpeed(100, -1)).toBe(95)
    expect(nudgeBossSpeed(95, 1)).toBe(100)
    expect(nudgeBossSpeed(112, 1)).toBe(125)
    expect(nudgeBossSpeed(600, 1)).toBe(600)
    expect(nudgeBossSpeed(25, -1)).toBe(25)
    for (let p = BOSS_SPEED.min; p <= BOSS_SPEED.max; p += BOSS_SPEED.step)
      expect(bossSpeedFromRatio(bossSpeedToRatio(p))).toBe(p)
  })

  it('borne et relit la valeur retenue', () => {
    expect(clampBossSpeed(10)).toBe(BOSS_SPEED.min)
    expect(clampBossSpeed(30)).toBe(30)
    expect(clampBossSpeed(999)).toBe(BOSS_SPEED.max)
    expect(clampBossSpeed(87.4)).toBe(87)
    expect(clampBossSpeed(Number.NaN)).toBeNull()
    expect(parseBossSpeed(null).percent).toBe(BOSS_SPEED.default)
    expect(parseBossSpeed('{"percent":80}').percent).toBe(80)
    expect(parseBossSpeed('{"percent":300}').percent).toBe(300)
    expect(parseBossSpeed('{"percent":900}').percent).toBe(BOSS_SPEED.max)
    expect(parseBossSpeed('oups').percent).toBe(BOSS_SPEED.default)
  })
})
