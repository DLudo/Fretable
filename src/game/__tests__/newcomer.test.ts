import { beforeEach, describe, expect, it, vi } from 'vitest'

import { coinReward, creditWallet, resetWallet } from '@/game/coins'
import { completePrologue, isNewcomer, resetPrologue } from '@/game/initiation'
import { rememberWin, resetProgress } from '@/game/progress'

describe('tout premier lancement', () => {
  // Les tests tournent sans navigateur : un stockage en mémoire en tient lieu.
  const store = new Map<string, string>()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  })
  beforeEach(() => {
    store.clear()
    resetWallet()
    resetProgress()
    resetPrologue()
  })

  it("mène à l'entraînement un joueur qui n'a jamais joué", () => {
    expect(isNewcomer()).toBe(true)
  })

  it("rend l'accueil une fois l'entraînement achevé ou passé", () => {
    completePrologue()
    expect(isNewcomer()).toBe(false)
  })

  it("n'y renvoie pas un joueur d'avant l'initiation", () => {
    rememberWin('t1-position-1', 0, 2)
    expect(isNewcomer()).toBe(false)
    resetProgress()
    // Une défaite suffit : son score a crédité des pièces.
    creditWallet('classic:3:1234', coinReward({ score: 800, stars: 0 }))
    expect(isNewcomer()).toBe(false)
  })
})
