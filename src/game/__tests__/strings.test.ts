import { describe, expect, it } from 'vitest'

import { GAME_FEEL, ITEM_RULES } from '@/game/config'
import { dangerAt, inDanger, isOnLastHeart, isRunningOut } from '@/game/engine/danger'
import { gameReducer } from '@/game/engine/reducer'
import { NO_PERKS, type Challenge, type GameState, type Perks } from '@/game/engine/types'
import type { PitchClass } from '@/game/music/notes'

import { TEST_LEVEL, testState } from './fixtures'

const REVEAL_MS = ITEM_RULES.strings.revealMs

const challenge = (id: number, extra: Partial<Challenge> = {}): Challenge => ({
  id,
  stringIndex: 0,
  fret: 1,
  pc: 5,
  ...extra,
})

/** Partie du niveau d'essai (30 s), lancée à 1 000 ms. */
const started = (perks: Partial<Perks> = {}, level = TEST_LEVEL): GameState =>
  gameReducer(
    { ...testState(), level },
    { type: 'start', now: 1000, challenge: challenge(1), perks: { ...NO_PERKS, ...perks } },
  )

const reveal = (s: GameState, now: number) => gameReducer(s, { type: 'revealStrings', now })

describe('danger : la règle du liseré rouge', () => {
  // 30 s de partie : le dernier quart commence à 22,5 s de jeu, soit 23 500 ms.
  const dangerFrom = 1000 + TEST_LEVEL.durationMs * (1 - GAME_FEEL.runningOutRatio)

  it('s’allume dans le dernier quart du chrono, jusqu’à son terme', () => {
    const s = started()
    expect(dangerAt(s)).toBe(dangerFrom)
    expect(inDanger(s, dangerFrom - 1)).toBe(false)
    expect(inDanger(s, dangerFrom)).toBe(true)
    expect(inDanger(s, 1000 + TEST_LEVEL.durationMs)).toBe(false)
    // La règle du minuteur : même seuil, sur le temps restant.
    expect(isRunningOut(s, TEST_LEVEL.durationMs * GAME_FEEL.runningOutRatio)).toBe(true)
    expect(isRunningOut(s, TEST_LEVEL.durationMs * GAME_FEEL.runningOutRatio + 1)).toBe(false)
  })

  it('recule avec le temps accordé, et s’éteint en pause ou suspendue', () => {
    const s = started()
    const boosted = { ...s, bonusTimeMs: 10_000 }
    expect(dangerAt(boosted)).toBe(1000 + 40_000 * (1 - GAME_FEEL.runningOutRatio))
    expect(dangerAt({ ...s, pausedAt: 5000 })).toBeNull()
    expect(inDanger({ ...s, suspendedAt: 25_000 }, 26_000)).toBe(false)
  })

  it('s’allume sur le dernier cœur d’une partie à vies, sans chrono', () => {
    const guardian = { ...TEST_LEVEL, modifiers: { lives: 3, ringMs: 4000 } }
    let s = started({}, guardian)
    expect(dangerAt(s)).toBeNull()
    for (const [i, now] of [2000, 3000].entries()) {
      s = gameReducer(s, { type: 'guess', pc: 6 as PitchClass, now })
      s = gameReducer(s, { type: 'next', challenge: challenge(i + 2), now: now + 500 })
    }
    expect(isOnLastHeart(s)).toBe(true)
    expect(dangerAt(s)).toBe(s.startedAt)
    expect(inDanger(s, 4000)).toBe(true)
  })
})

describe('cordes neuves', () => {
  const dangerFrom = 1000 + TEST_LEVEL.durationMs * (1 - GAME_FEEL.runningOutRatio)

  it('attendent le danger, puis nomment les notes à partir de cet instant, une seule fois', () => {
    const s = started({ revealMs: REVEAL_MS })
    expect(s.revealFromMs).toBeNull()
    // Hors danger, rien ne se déclenche.
    expect(reveal(s, dangerFrom - 1)).toBe(s)
    const fired = reveal(s, dangerFrom)
    // Temps de jeu au déclenchement : 22,5 s.
    expect(fired.revealFromMs).toBe(dangerFrom - 1000)
    expect(reveal(fired, dangerFrom + 2000)).toBe(fired)
  })

  it('ne font rien sans elles', () => {
    const s = started()
    expect(reveal(s, dangerFrom)).toBe(s)
  })

  it('comptent le temps de jeu, pauses déduites', () => {
    const s = { ...started({ revealMs: REVEAL_MS }), pausedMs: 3000 }
    const fired = reveal(s, dangerFrom + 3000)
    expect(fired.revealFromMs).toBe(dangerFrom - 1000)
  })

  it('remportées en butin, s’arment et se déclenchent aussitôt si la partie est déjà en danger', () => {
    const loot = { pool: ['strings' as const], partition: [], revealMs: REVEAL_MS }
    let s = gameReducer(
      { ...testState(), level: TEST_LEVEL },
      {
        type: 'start',
        now: 1000,
        challenge: challenge(1, { loot: 'strings' }),
        perks: { ...NO_PERKS, loot },
      },
    )
    s = gameReducer(s, { type: 'guess', pc: 5, now: dangerFrom + 500 })
    expect(s.perks.revealMs).toBe(REVEAL_MS)
    expect(s.revealFromMs).toBeNull()
    expect(dangerAt(s)).toBe(dangerFrom)
    expect(reveal(s, dangerFrom + 500).revealFromMs).toBe(dangerFrom + 500 - 1000)
  })
})
