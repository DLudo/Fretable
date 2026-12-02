import type { ReactNode } from 'react'
import { AudioWaveform, Beer, FileMusic, Flame, Guitar, HeartPulse, Speaker } from 'lucide-react'

import { useWallet } from '@/game/coins'
import { COMBO_RULES, ITEM_RULES } from '@/game/config'
import { hasUpgrade, isArmed } from '@/game/items'
import { cn } from '@/lib/utils'

const seconds = (ms: number) => `${Math.round(ms / 100) / 10}`.replace('.', ',')

/**
 * Objets qui agiront sur la prochaine partie classique, rappelés avant son
 * départ : consommables activés, améliorations acquises. Rien sans objet.
 */
export function ActiveItems({
  boss = false,
  className,
}: {
  /** Contre le boss : l'ampli, sans jauge de combo à allonger, n'y est pas rappelé. */
  boss?: boolean
  className?: string
}): ReactNode {
  const { inventory } = useWallet()
  const lamps = isArmed(inventory, 'lamps')
  const partition = isArmed(inventory, 'partition')
  const pick = isArmed(inventory, 'pick')
  const strings = isArmed(inventory, 'strings')
  const beer = isArmed(inventory, 'beer')
  const echo = isArmed(inventory, 'echo')
  const amp = !boss && hasUpgrade(inventory, 'amp50')
  if (!lamps && !partition && !pick && !strings && !beer && !echo && !amp) return null
  return (
    <ul
      data-slot="active-items"
      aria-label="Objets actifs pour cette partie"
      className={cn('flex flex-wrap gap-1.5 text-xs', className)}
    >
      {lamps && (
        <li className="inline-flex items-center gap-1 rounded-full bg-combo-fire px-2 py-0.5 font-medium text-combo-fire-foreground">
          <Flame aria-hidden className="size-3.5" />
          Lampes en surchauffe : score ×{ITEM_RULES.lamps.scoreMultiplier}
        </li>
      )}
      {partition && (
        <li className="inline-flex items-center gap-1 rounded-full bg-assist px-2 py-0.5 font-medium text-assist-foreground">
          <FileMusic aria-hidden className="size-3.5" />
          Partoche de l’enfer : tes {ITEM_RULES.partition.notes} notes fragiles ×
          {ITEM_RULES.partition.multiplier}
        </li>
      )}
      {pick && (
        <li className="inline-flex items-center gap-1 rounded-full bg-feedback-success px-2 py-0.5 font-medium text-feedback-success-foreground">
          <HeartPulse aria-hidden className="size-3.5" />
          Médiator neuf : une seconde chance
        </li>
      )}
      {strings && (
        <li className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 font-medium text-secondary-foreground">
          <Guitar aria-hidden className="size-3.5" />
          Cordes neuves : notes affichées {seconds(ITEM_RULES.strings.revealMs)} s
        </li>
      )}
      {beer && (
        <li className="inline-flex items-center gap-1 rounded-full bg-triad px-2 py-0.5 font-medium text-triad-foreground">
          <Beer aria-hidden className="size-3.5" />
          Bière : {boss ? 'notes bonus' : 'triades'} ×{ITEM_RULES.beer.triadChanceMultiplier}
        </li>
      )}
      {echo && (
        <li className="inline-flex items-center gap-1 rounded-full bg-combo px-2 py-0.5 font-medium text-combo-foreground">
          <AudioWaveform aria-hidden className="size-3.5" />
          Pédale d’écho : {boss ? 'un échec pardonné' : 'une erreur pardonnée'} au combo
        </li>
      )}
      {amp && (
        <li className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium text-foreground">
          <Speaker aria-hidden className="size-3.5" />
          Ampli 50 W : combo de {seconds(COMBO_RULES.durationMs + ITEM_RULES.amp50.comboBonusMs)} s
        </li>
      )}
    </ul>
  )
}
