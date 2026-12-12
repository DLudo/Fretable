import type { ReactNode } from 'react'
import {
  Backpack,
  ChartColumn,
  GraduationCap,
  Joystick,
  Lock,
  Play,
  Settings,
  Swords,
} from 'lucide-react'

import neckslayerLogo from '@/assets/neckslayer-logo.webp'
import { CoinBalance } from '@/components/game/coins'
import { ActiveItems } from '@/components/inventory'
import { Button } from '@/components/ui/button'
import { updateWallet } from '@/game/coins'
import { challengesUnlocked } from '@/game/challenges'
import { useProgress } from '@/game/progress'
import { useTapBurst } from '@/hooks/useTapBurst'
import { cn } from '@/lib/utils'

export interface HomeScreenProps {
  onPlay: () => void
  /** Arcade : une partie rapide d'une minute, calée sur le temps de réaction moyen du joueur. */
  onArcade: () => void
  /**
   * Challenges : des boss sur leur musique, une fois la campagne finie. Avant,
   * le bouton porte un cadenas, mais ouvre l'écran, qui montre ce qui attend.
   */
  onChallenges: () => void
  /** Entraînement : le prologue de l'initiation (clavier, puis notes naturelles corde par corde). */
  onTraining: () => void
  onInventory: () => void
  onStats: () => void
  onSettings: () => void
}

/** Bouton du menu : sur écran bas, quatre par ligne (trois écarts de `gap-2` à partager). */
const BUTTON = 'short:flex-1 short:basis-[calc((100%-1.5rem)/4)]'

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
  onChallenges,
  onTraining,
  onInventory,
  onStats,
  onSettings,
}: HomeScreenProps): ReactNode {
  // Cinq clics rapprochés sur le titre ou sur le solde : un million de pièces,
  // pour tester la boutique.
  const onTitleTap = useTapBurst(5, grantTestCoins)
  const onBalanceTap = useTapBurst(5, grantTestCoins)
  // Campagne finie : les challenges passent au premier plan, juste après « Jouer ».
  const challengesOpen = challengesUnlocked(useProgress())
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
          les sept se rangent par quatre, sur deux lignes (`BUTTON`). */}
      <nav
        aria-label="Menu principal"
        className="flex w-full max-w-xs flex-col gap-3 short:max-w-3xl short:flex-row short:flex-wrap short:justify-center short:gap-2"
      >
        <Button size="lg" className={BUTTON} autoFocus onClick={onPlay}>
          <Play aria-hidden />
          Jouer
        </Button>
        <Button
          size="lg"
          variant="outline"
          data-slot="home-challenges"
          data-locked={!challengesOpen || undefined}
          className={cn(
            BUTTON,
            challengesOpen
              ? 'border-boss-violet shadow-[0_0_18px_-6px_var(--boss-violet)] dark:border-boss-violet [&_svg]:text-boss-violet'
              : 'text-muted-foreground',
          )}
          onClick={onChallenges}
        >
          {challengesOpen ? <Swords aria-hidden /> : <Lock aria-hidden />}
          Challenges
          {!challengesOpen && <span className="sr-only"> (verrouillés)</span>}
        </Button>
        <Button size="lg" variant="outline" className={BUTTON} onClick={onArcade}>
          <Joystick aria-hidden />
          Arcade
        </Button>
        <Button size="lg" variant="outline" className={BUTTON} onClick={onTraining}>
          <GraduationCap aria-hidden />
          Entraînement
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
