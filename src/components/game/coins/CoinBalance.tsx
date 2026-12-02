import type { ReactNode } from 'react'

import { formatScore } from '@/components/game/hud'
import { useWallet } from '@/game/coins'
import { cn } from '@/lib/utils'
import { Coin } from './Coin'

/** Solde du portefeuille, rappelé sur les écrans d'avant partie. */
export function CoinBalance({
  className,
  onClick,
}: {
  className?: string
  /** Clic sur le solde (raccourci de test caché de l'accueil). */
  onClick?: () => void
}): ReactNode {
  const { balance } = useWallet()
  return (
    <p
      data-slot="coin-balance"
      onClick={onClick}
      className={cn(
        'flex items-center gap-1.5 text-sm text-muted-foreground',
        onClick && 'select-none',
        className,
      )}
    >
      <Coin className="size-4" />
      <span>
        Tes pièces :{' '}
        <strong className="font-semibold text-foreground tabular-nums">
          {formatScore(balance)}
        </strong>
      </span>
    </p>
  )
}
