import type { ReactNode } from 'react'
import { Backpack, ChartColumn, Joystick, Play, Settings, Tent } from 'lucide-react'

import neckslayerLogo from '@/assets/neckslayer-logo.webp'
import { CoinBalance } from '@/components/game/coins'
import { ActiveItems } from '@/components/inventory'
import { Button } from '@/components/ui/button'
import { updateWallet } from '@/game/coins'
import { useTapBurst } from '@/hooks/useTapBurst'

export interface HomeScreenProps {
  onPlay: () => void
  /** Arcade : une partie rapide d'une minute, calée sur le temps de réaction moyen du joueur. */
  onArcade: () => void
  /** Training camp : le Learning basics (parcours explicatif) ou Custom practice (séance sur mesure). */
  onTraining: () => void
  onInventory: () => void
  onStats: () => void
  onSettings: () => void
}

/** Bouton du menu : sur écran bas, trois par ligne (deux écarts de `gap-2` à partager). */
const BUTTON = 'short:flex-1 short:basis-[calc((100%-1rem)/3)]'

/** Pièces offertes par le raccourci de test caché du titre. */
const TEST_COINS = 1_000_000

/** Raccourci de test caché : crédite `TEST_COINS` pièces au portefeuille. */
const grantTestCoins = () =>
  updateWallet((state) => ({ ...state, balance: state.balance + TEST_COINS }))

/**
 * Écran d'accueil : jouer (le monde, ou une partie d'arcade d'une minute),
 * ouvrir l'inventaire pour acheter et activer des objets avec les pièces
 * gagnées, ou les statistiques pour voir sa progression sur le manche. Le
 * solde et les objets actifs y sont rappelés.
 */
export function HomeScreen({
  onPlay,
  onArcade,
  onTraining,
  onInventory,
  onStats,
  onSettings,
}: HomeScreenProps): ReactNode {
  // Cinq clics rapprochés sur le titre ou sur le solde : un million de pièces,
  // pour tester la boutique.
  const onTitleTap = useTapBurst(5, grantTestCoins)
  const onBalanceTap = useTapBurst(5, grantTestCoins)
  return (
    <div
      data-slot="home-screen"
      className="flex h-dvh flex-col items-center justify-center gap-8 overflow-y-auto px-6 py-8 text-center short:gap-5 short:py-4"
    >
      <header className="flex flex-col items-center gap-3 short:gap-2">
        {/* Logo provisoire : lettres argent sur halo rose, fond transparent. */}
        <h1 onClick={onTitleTap} className="select-none">
          <img
            src={neckslayerLogo}
            alt="Neckslayer"
            width={815}
            height={340}
            draggable={false}
            className="h-auto w-80 max-w-full short:w-52"
          />
        </h1>
        <p className="max-w-xs text-sm text-muted-foreground">
          Retrouve chaque note du manche, du sillet à la douzième case.
        </p>
      </header>
      {/* En colonne, chaque bouton garde sa hauteur (`lg`, 40 px) ; `flex-1` ne
          répartit la largeur que lorsqu'ils sont côte à côte, sur écran bas, où
          les six se rangent par trois, sur deux lignes égales (`BUTTON`). */}
      <nav
        aria-label="Menu principal"
        className="flex w-full max-w-xs flex-col gap-3 short:max-w-3xl short:flex-row short:flex-wrap short:justify-center short:gap-2"
      >
        <Button size="lg" className={BUTTON} autoFocus onClick={onPlay}>
          <Play aria-hidden />
          Jouer
        </Button>
        <Button size="lg" variant="outline" className={BUTTON} onClick={onArcade}>
          <Joystick aria-hidden />
          Arcade
        </Button>
        <Button
          size="lg"
          variant="outline"
          className={BUTTON}
          data-slot="home-training"
          onClick={onTraining}
        >
          <Tent aria-hidden />
          Training camp
        </Button>
        <Button size="lg" variant="outline" className={BUTTON} onClick={onInventory}>
          <Backpack aria-hidden />
          Inventaire
        </Button>
        <Button size="lg" variant="outline" className={BUTTON} onClick={onStats}>
          <ChartColumn aria-hidden />
          Statistiques
        </Button>
        <Button size="lg" variant="outline" className={BUTTON} onClick={onSettings}>
          <Settings aria-hidden />
          Réglages
        </Button>
      </nav>
      <div className="flex flex-col items-center gap-2">
        <CoinBalance onClick={onBalanceTap} />
        <ActiveItems className="justify-center" />
      </div>
    </div>
  )
}
