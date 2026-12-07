import { beforeEach, describe, expect, it } from 'vitest'

import { readWallet, resetWallet } from '@/game/coins'
import { LOOT_RULES } from '@/game/config'
import { lootSpawned, rollLoot } from '@/game/engine/loot'
import { gameReducer } from '@/game/engine/reducer'
import type { Challenge, GameState } from '@/game/engine/types'
import { CONSUMABLES, grantConsumable, ownedCount } from '@/game/items'
import type { PitchClass } from '@/game/music/notes'

import { testState } from './fixtures'

const challenge = (id: number, extra: Partial<Challenge> = {}): Challenge => ({
  id,
  stringIndex: 0,
  fret: 1,
  pc: 5,
  ...extra,
})

/** Tirages fixés à l'avance, puis 0 indéfiniment. */
const sequence =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0

const started = (): GameState =>
  gameReducer(testState(), { type: 'start', now: 1000, challenge: challenge(1, { loot: 'beer' }) })

describe('butin', () => {
  beforeEach(() => resetWallet())

  it('tombe rarement, et peut être n’importe quel consommable', () => {
    expect(rollLoot(sequence(LOOT_RULES.chance), 0)).toBeNull()
    expect(rollLoot(sequence(0, 0), 0)).toBe(CONSUMABLES[0].id)
    expect(rollLoot(sequence(0, 0.999), 0)).toBe(CONSUMABLES.at(-1)!.id)
  })

  it(`ne dépasse jamais ${LOOT_RULES.maxPerGame} consommables par partie`, () => {
    expect(rollLoot(sequence(0, 0), LOOT_RULES.maxPerGame - 1)).not.toBeNull()
    expect(rollLoot(() => 0, LOOT_RULES.maxPerGame)).toBeNull()
  })

  it('compte les butins apparus, trouvés ou manqués', () => {
    let s = started()
    s = gameReducer(s, { type: 'guess', pc: 6 as PitchClass, now: 2000 })
    expect(s.lastResult?.loot).toBeUndefined()
    s = gameReducer(s, { type: 'next', challenge: challenge(2, { loot: 'lamps' }), now: 2500 })
    s = gameReducer(s, { type: 'guess', pc: 5, now: 3000 })
    expect(s.lastResult?.loot).toBe('lamps')
    s = gameReducer(s, { type: 'next', challenge: challenge(3), now: 3500 })
    s = gameReducer(s, { type: 'guess', pc: 5, now: 4000 })
    expect(lootSpawned(s.results)).toBe(2)
  })

  it('rejoint la réserve de l’inventaire, sans rien coûter', () => {
    const before = readWallet().balance
    grantConsumable('echo')
    grantConsumable('echo')
    expect(ownedCount(readWallet().inventory, 'echo')).toBe(2)
    expect(readWallet().balance).toBe(before)
  })
})
