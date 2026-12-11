import type { ReactNode } from 'react'
import { Backpack, ChartColumn, GraduationCap, Joystick, Play, Settings } from 'lucide-react'

import { CoinBalance } from '@/components/game/coins'
import { ActiveItems } from '@/components/inventory'
import { Button } from '@/components/ui/button'
import { updateWallet } from '@/game/coins'
import { useTapBurst } from '@/hooks/useTapBurst'

export interface HomeScreenProps {
  onPlay: () => void
  /** Arcade : une partie rapide d'une minute, calée sur le temps de réaction moyen du joueur. */
  onArcade: () => void
  /** Entraînement : le prologue de l'initiation (clavier, puis notes naturelles corde par corde). */
  onTraining: () => void
  onInventory: () => void
  onStats: () => void
  onSettings: () => void
}

/** Six cordes et une note : le manche du jeu, en motif d'accueil. */
function NeckMotif() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 160 44"
      className="h-11 w-40 text-muted-foreground"
      fill="none"
      stroke="currentColor"
    >
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <line
          key={i}
          x1="0"
          x2="160"
          y1={4 + i * 7.2}
          y2={4 + i * 7.2}
          strokeWidth={0.6 + i * 0.25}
          opacity={0.6}
        />
      ))}
      {[40, 80, 120].map((x) => (
        <line key={x} x1={x} x2={x} y1="1" y2="43" strokeWidth="1.5" opacity={0.35} />
      ))}
      <circle
        cx="100"
        cy={4 + 3 * 7.2}
        r="5"
        fill="var(--marker)"
        stroke="var(--background)"
        strokeWidth="1.5"
      />
    </svg>
  )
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
        <NeckMotif />
        <h1
          onClick={onTitleTap}
          className="text-4xl font-semibold tracking-tight select-none short:text-3xl"
        >
          Fretable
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
