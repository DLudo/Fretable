import { beforeEach, describe, expect, it, vi } from 'vitest'

import { creditWallet, readWallet, resetWallet } from '@/game/coins'
import { ITEM_RULES } from '@/game/config'
import { createOctaveChallenge, tunerCanRetry } from '@/game/engine/challenge'
import { NO_PERKS } from '@/game/engine/types'
import { buyItem, hasUpgrade, perksFor, revealMsFor } from '@/game/items'
import { FULL_NECK_LEVEL, getLevel, levelIndexOf } from '@/game/levels/levels'
import { midiAt, STANDARD_TUNING } from '@/game/music/tuning'
import { PLAYER_PROFILES, simulateClassicGame } from '@/game/sim/simulate'

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

describe('améliorations permanentes', () => {
  const store = new Map<string, string>()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  })
  const fund = (coins: number) =>
    creditWallet(`test:${coins}:${Math.random()}`, {
      fromScore: coins,
      completion: 0,
      stars: 0,
      total: coins,
    })

  beforeEach(() => {
    store.clear()
    resetWallet()
  })

  it('prix : 400 000, 300 000 et 300 000 pièces', () => {
    expect(ITEM_RULES.amp100.price).toBe(400_000)
    expect(ITEM_RULES.humbucker.price).toBe(300_000)
    expect(ITEM_RULES.tuner.price).toBe(300_000)
  })

  it('l’ampli 100 W attend le 50 W, puis le remplace : 4 s de combo en plus', () => {
    fund(1_000_000)
    expect(buyItem('amp100')).toBe('locked')
    expect(readWallet().balance).toBe(1_000_000)
    expect(buyItem('amp50')).toBe('bought')
    expect(perksFor(readWallet().inventory).comboBonusMs).toBe(ITEM_RULES.amp50.comboBonusMs)
    expect(buyItem('amp100')).toBe('bought')
    const { inventory } = readWallet()
    expect(hasUpgrade(inventory, 'amp100')).toBe(true)
    expect(perksFor(inventory).comboBonusMs).toBe(4000)
  })

  it('le double humbucker prolonge les cordes neuves de 2 s, et rien sans elles', () => {
    fund(300_000)
    expect(revealMsFor(readWallet().inventory, true)).toBe(5000)
    buyItem('humbucker')
    expect(revealMsFor(readWallet().inventory, true)).toBe(7000)
    expect(revealMsFor(readWallet().inventory, false)).toBe(0)
  })

  it('le tuner s’active avec son achat', () => {
    expect(perksFor(readWallet().inventory).tuner).toBe(false)
    fund(300_000)
    buyItem('tuner')
    expect(perksFor(readWallet().inventory).tuner).toBe(true)
  })

  it('la Passion ajoute une vie, pour 200 000 pièces', () => {
    expect(perksFor(readWallet().inventory).extraLives).toBe(0)
    fund(199_999)
    expect(buyItem('passion')).toBe('insufficient')
    fund(1)
    expect(buyItem('passion')).toBe('bought')
    expect(perksFor(readWallet().inventory).extraLives).toBe(1)
  })
})

describe('tuner', () => {
  const tuning = STANDARD_TUNING

  it('fait revenir la note à l’octave, ailleurs sur le manche', () => {
    const missed = { stringIndex: 0, fret: 3, pc: 7 as const }
    for (let seed = 1; seed < 30; seed++) {
      const back = createOctaveChallenge(9, FULL_NECK_LEVEL, tuning, seeded(seed), missed)!
      expect(back.pc).toBe(missed.pc)
      expect(back.octave).toBeDefined()
      const delta = midiAt(tuning, back.stringIndex, back.fret) - midiAt(tuning, 0, 3)
      expect(Math.abs(delta)).toBe(12)
      expect(delta > 0 ? 'up' : 'down').toBe(back.octave)
    }
  })

  it('sur un niveau d’une seule corde, va chercher l’octave sur une autre', () => {
    const single = getLevel(levelIndexOf('string-0'))
    const back = createOctaveChallenge(9, single, tuning, seeded(4), {
      stringIndex: 0,
      fret: 5,
      pc: 9,
    })
    expect(back).not.toBeNull()
    expect(back!.stringIndex).not.toBe(0)
  })

  it('ne rattrape que les notes ordinaires ratées, sans s’enchaîner', () => {
    const plain = { id: 1, stringIndex: 0, fret: 3, pc: 7 as const }
    expect(tunerCanRetry({ correct: false, challenge: plain }, null)).toBe(true)
    expect(tunerCanRetry({ correct: true, challenge: plain }, null)).toBe(false)
    expect(tunerCanRetry({ correct: false, challenge: { ...plain, triad: true } }, null)).toBe(
      false,
    )
    expect(tunerCanRetry({ correct: false, challenge: { ...plain, octave: 'up' } }, null)).toBe(
      false,
    )
  })

  it('fait revenir environ 30 % des notes ratées, en parties simulées', () => {
    let missed = 0
    let returned = 0
    const neck = levelIndexOf('neck-1')
    for (let seed = 1; seed <= 80; seed++) {
      const state = simulateClassicGame(PLAYER_PROFILES.average, seed, neck, undefined, {
        ...NO_PERKS,
        tuner: true,
      })
      state.results.forEach((result, i) => {
        if (tunerCanRetry(result, null) && i + 1 < state.results.length) {
          missed++
          if (state.results[i + 1].challenge.octave) returned++
        }
      })
    }
    expect(missed).toBeGreaterThan(50)
    expect(returned / missed).toBeGreaterThan(0.18)
    expect(returned / missed).toBeLessThan(0.42)
  })
})
