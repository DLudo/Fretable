import { useId, type ReactNode } from 'react'

import { CoinBalance } from '@/components/game/coins'
import { SubScreen } from '@/components/screen'
import { CONSUMABLES, UPGRADES, type ItemInfo } from '@/game/items'
import { HeroPicker } from './HeroPicker'
import { ItemCard } from './ItemCard'

export interface InventoryScreenProps {
  /** Retour à l'accueil (bouton, ou touche Échap). */
  onBack: () => void
}

/**
 * Inventaire du joueur, qui fait aussi boutique : les consommables, à usage
 * unique, et les améliorations permanentes, payés avec les pièces gagnées en
 * jouant. Les consommables agissent aussi contre le boss ; l'ampli, en partie
 * classique seulement.
 */
export function InventoryScreen({ onBack }: InventoryScreenProps): ReactNode {
  return (
    <SubScreen
      slot="inventory-screen"
      title="Inventaire"
      onBack={onBack}
      trailing={<CoinBalance className="ml-auto pr-2" />}
    >
      {/* Le héros d'abord : il change les règles de toutes les parties. */}
      <HeroPicker className="mb-8" />
      {/* Les deux rayons côte à côte dès que la largeur le permet (téléphone à
          l'horizontale compris) : la hauteur, rare, reste aux cartes. */}
      <div className="mx-auto grid max-w-3xl gap-8 md:grid-cols-2 md:gap-6">
        <ItemSection
          title="Consommables"
          hint="À usage unique : active-en un avant une partie ou un combat contre le boss, il sera consommé à son départ ; le médiator, lui, attend la partie où il te sauve."
          items={CONSUMABLES}
        />
        <ItemSection
          title="Améliorations permanentes"
          hint="Achetées une fois, elles agissent sur toutes tes parties classiques (le boss n’a pas de jauge de combo)."
          items={UPGRADES}
        />
      </div>
    </SubScreen>
  )
}

function ItemSection({
  title,
  hint,
  items,
}: {
  title: string
  hint: string
  items: readonly ItemInfo[]
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 md:grid-cols-1">
        {items.map((item) => (
          <ItemCard key={item.id} item={item} />
        ))}
      </ul>
    </section>
  )
}
