import { ITEM_RULES } from '@/game/config'
import type { Inventory } from '@/game/coins/wallet'
import { NO_PERKS, type Perks } from '@/game/engine/types'
import { hasUpgrade } from './inventory'

/**
 * Bonus que les améliorations permanentes du joueur apportent à une partie
 * classique : l'ampli le plus puissant installé (le 100 W remplace le 50 W),
 * le tuner, et la Passion (une vie de plus).
 */
export function perksFor(inventory: Inventory): Perks {
  const comboBonusMs = hasUpgrade(inventory, 'amp100')
    ? ITEM_RULES.amp100.comboBonusMs
    : hasUpgrade(inventory, 'amp50')
      ? ITEM_RULES.amp50.comboBonusMs
      : 0
  return {
    ...NO_PERKS,
    comboBonusMs,
    tuner: hasUpgrade(inventory, 'tuner'),
    extraLives: hasUpgrade(inventory, 'passion') ? ITEM_RULES.passion.lives : 0,
  }
}

/**
 * Durée pendant laquelle les cordes neuves nomment les notes (ms), une fois
 * déclenchées, prolongée par le double humbucker ; 0 si les cordes neuves ne
 * servent pas à cette partie.
 */
export function revealMsFor(inventory: Inventory, strings: boolean): number {
  if (!strings) return 0
  const bonus = hasUpgrade(inventory, 'humbucker') ? ITEM_RULES.humbucker.revealBonusMs : 0
  return ITEM_RULES.strings.revealMs + bonus
}
