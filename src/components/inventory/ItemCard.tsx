import { useEffect, useId, useState, type ReactNode } from 'react'
import {
  AudioWaveform,
  Beer,
  Check,
  FileMusic,
  Flame,
  Gauge,
  Guitar,
  Heart,
  HeartPulse,
  Lock,
  Magnet,
  ShoppingCart,
  Speaker,
  type LucideIcon,
} from 'lucide-react'

import { Coin } from '@/components/game/coins'
import { formatScore } from '@/components/game/hud'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useWallet } from '@/game/coins'
import {
  buyItem,
  hasUpgrade,
  isArmed,
  isConsumableId,
  itemInfo,
  isUpgradeId,
  ownedCount,
  setArmed,
  type ItemId,
  type ItemInfo,
} from '@/game/items'
import { cn } from '@/lib/utils'

/** Le second appui confirme l'achat ; passé ce délai, il faut recommencer (ms). */
const CONFIRM_MS = 3000
/** Durée du message « Acheté » (ms). */
const DONE_MS = 2000

/**
 * Icône et teintes de chaque objet : vignette, et pour un consommable, bordure
 * de la carte et interrupteur une fois activé.
 */
const LOOKS: Record<ItemId, { icon: LucideIcon; tone: string; armed?: string; toggle?: string }> = {
  lamps: {
    icon: Flame,
    tone: 'bg-combo-fire text-combo-fire-foreground',
    armed: 'border-combo-fire',
    toggle: 'data-[state=checked]:bg-combo-fire',
  },
  partition: {
    icon: FileMusic,
    tone: 'bg-assist text-assist-foreground',
    armed: 'border-assist',
    toggle: 'data-[state=checked]:bg-assist',
  },
  pick: {
    icon: HeartPulse,
    tone: 'bg-feedback-success text-feedback-success-foreground',
    armed: 'border-feedback-success',
    toggle: 'data-[state=checked]:bg-feedback-success',
  },
  strings: {
    icon: Guitar,
    tone: 'bg-secondary text-secondary-foreground',
    armed: 'border-foreground',
    toggle: 'data-[state=checked]:bg-foreground',
  },
  beer: {
    icon: Beer,
    tone: 'bg-triad text-triad-foreground',
    armed: 'border-triad',
    toggle: 'data-[state=checked]:bg-triad',
  },
  echo: {
    icon: AudioWaveform,
    tone: 'bg-combo text-combo-foreground',
    armed: 'border-combo',
    toggle: 'data-[state=checked]:bg-combo',
  },
  amp50: { icon: Speaker, tone: 'bg-combo text-combo-foreground' },
  amp100: { icon: Speaker, tone: 'bg-combo-fire text-combo-fire-foreground' },
  humbucker: { icon: Magnet, tone: 'bg-secondary text-secondary-foreground' },
  tuner: { icon: Gauge, tone: 'bg-feedback-success text-feedback-success-foreground' },
  passion: { icon: Heart, tone: 'bg-feedback-error text-feedback-error-foreground' },
}

/**
 * Carte d'un objet de l'inventaire : son effet, son prix, ce que le joueur en
 * possède. Un achat se confirme d'un second appui, pour qu'un toucher
 * malencontreux ne dépense rien. Un consommable en réserve s'active pour la
 * prochaine partie ; une amélioration acquise est simplement installée.
 */
export function ItemCard({ item }: { item: ItemInfo }): ReactNode {
  const id = useId()
  const { balance, inventory } = useWallet()
  const [confirming, setConfirming] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (!confirming) return
    const timer = window.setTimeout(() => setConfirming(false), CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [confirming])
  useEffect(() => {
    if (!done) return
    const timer = window.setTimeout(() => setDone(false), DONE_MS)
    return () => window.clearTimeout(timer)
  }, [done])

  const consumableId = isConsumableId(item.id) ? item.id : null
  const consumable = consumableId !== null
  const stock = consumableId ? ownedCount(inventory, consumableId) : 0
  const installed = isUpgradeId(item.id) && hasUpgrade(inventory, item.id)
  const armed = consumableId !== null && isArmed(inventory, consumableId)
  const missing = Math.max(0, item.price - balance)
  // Amélioration qui en prolonge une autre, pas encore installée : elle attend.
  const prerequisite = item.requires && !hasUpgrade(inventory, item.requires) ? item.requires : null
  const look = LOOKS[item.id]
  const Icon = look.icon

  const buy = () => {
    if (!confirming) return setConfirming(true)
    setConfirming(false)
    if (buyItem(item.id) === 'bought') setDone(true)
  }

  return (
    <li
      data-slot="item-card"
      data-item={item.id}
      data-armed={armed || undefined}
      className={cn(
        'flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-sm transition-colors',
        armed && look.armed,
      )}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn('grid size-10 shrink-0 place-items-center rounded-lg', look.tone)}
        >
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={`${id}-name`} className="leading-tight font-semibold">
            {item.name}
          </h3>
          <p className="text-sm text-muted-foreground">{item.effect}</p>
        </div>
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums">
          <Coin className="size-4" />
          {formatScore(item.price)}
          <span className="sr-only">pièces</span>
        </span>
        {installed ? (
          <Badge variant="secondary" className="gap-1">
            <Check aria-hidden />
            Installée
          </Badge>
        ) : prerequisite ? (
          <Badge variant="outline" className="gap-1">
            <Lock aria-hidden />
            Verrouillée
          </Badge>
        ) : (
          <Button
            size="sm"
            variant={confirming ? 'default' : 'outline'}
            disabled={missing > 0}
            aria-describedby={`${id}-name`}
            onClick={buy}
          >
            <ShoppingCart aria-hidden />
            {confirming ? 'Confirmer l’achat' : 'Acheter'}
          </Button>
        )}
      </div>

      {consumable && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
          <span className="text-muted-foreground">
            En réserve :{' '}
            <strong className="font-semibold text-foreground tabular-nums">{stock}</strong>
          </span>
          <label className="inline-flex items-center gap-2 select-none">
            <Switch
              checked={armed}
              disabled={stock === 0}
              onCheckedChange={(next) => consumableId && setArmed(consumableId, next)}
              className={look.toggle}
            />
            <span className={cn(stock === 0 && 'text-muted-foreground')}>
              Activer pour la prochaine partie
            </span>
          </label>
        </div>
      )}

      <p role="status" className="min-h-0 text-xs text-muted-foreground empty:hidden">
        {done
          ? consumable
            ? 'Acheté : il t’attend dans ta réserve.'
            : 'Achetée : elle agit dès ta prochaine partie.'
          : !installed && prerequisite
            ? `Nécessite d’abord : ${itemInfo(prerequisite).name}.`
            : !installed && missing > 0
              ? `Il te manque ${formatScore(missing)} pièces.`
              : ''}
      </p>
    </li>
  )
}
