import { describe, expect, it } from 'vitest'

import { BOSS_SPEED, bossRulesFor, clampBossSpeed, parseBossSpeed } from '@/game/boss'
import { BOSS_RULES } from '@/game/config'
import { WORLD } from '@/game/levels/levels'

describe('vitesse des notes du boss', () => {
  it("laisse l'allure du monde intacte à 100 %", () => {
    expect(bossRulesFor(WORLD, BOSS_SPEED.default)).toBe(BOSS_RULES)
  })

  it('ralentit ou accélère toute la partition, sans toucher aux fenêtres', () => {
    const slow = bossRulesFor(WORLD, 50)
    expect(slow.travelMs).toBe(BOSS_RULES.travelMs * 2)
    expect(slow.intervalMs).toBe(BOSS_RULES.intervalMs * 2)
    expect(slow.bonus.travelMs).toBe(BOSS_RULES.bonus.travelMs * 2)
    expect(slow.hold.durationMs).toBe(BOSS_RULES.hold.durationMs * 2)
    expect(slow.windows).toEqual(BOSS_RULES.windows)
    expect(bossRulesFor(WORLD, 150).travelMs).toBe(Math.round(BOSS_RULES.travelMs / 1.5))
  })

  it('borne et relit la valeur retenue', () => {
    expect(clampBossSpeed(10)).toBe(BOSS_SPEED.min)
    expect(clampBossSpeed(999)).toBe(BOSS_SPEED.max)
    expect(clampBossSpeed(87.4)).toBe(87)
    expect(clampBossSpeed(Number.NaN)).toBeNull()
    expect(parseBossSpeed(null).percent).toBe(BOSS_SPEED.default)
    expect(parseBossSpeed('{"percent":80}').percent).toBe(80)
    expect(parseBossSpeed('{"percent":300}').percent).toBe(BOSS_SPEED.max)
    expect(parseBossSpeed('oups').percent).toBe(BOSS_SPEED.default)
  })
})
