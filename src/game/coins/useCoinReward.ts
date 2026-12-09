import { useEffect } from 'react'

import { coinReward, type CoinGains } from './reward'
import { creditWallet, receiptFor, useWallet, type CoinReceipt } from './wallet'

/**
 * Crédite le portefeuille à la fin d'une partie et rend le reçu de ce crédit.
 * `key` identifie la partie (voir `gameCoinKey`) : `null` tant qu'elle n'est
 * pas finie. Le crédit est idempotent : doubles rendus, réouvertures de
 * l'écran de fin ou crédits faits dans un autre onglet n'en refont aucun, et
 * le reçu reste celui de cette partie.
 */
export function useCoinReward(
  key: string | null,
  { score, stars, guardian = 0, multiplier = 1, share = 1, claimed = false }: CoinGains,
): CoinReceipt | null {
  const wallet = useWallet()
  useEffect(() => {
    if (key !== null) {
      creditWallet(key, coinReward({ score, stars, guardian, multiplier, share, claimed }))
    }
  }, [key, score, stars, guardian, multiplier, share, claimed])
  return key !== null ? receiptFor(wallet, key) : null
}
