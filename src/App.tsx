import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'

import { GrainOverlay } from '@/effects/GrainOverlay'
import { BossScreen } from '@/components/game/boss'
import { GameScreen, type NextGame } from '@/components/game/GameScreen'
import { HomeButton } from '@/components/game/HomeButton'
import { ModeSwitch } from '@/components/game/ModeSwitch'
import { RotateGuard } from '@/components/game/orientation'
import { HomeScreen } from '@/components/home'
import { InventoryScreen } from '@/components/inventory'
import { PrologueScreen } from '@/components/prologue'
import { SettingsScreen } from '@/components/settings'
import { StatsScreen } from '@/components/stats'
import { WorldScreen } from '@/components/world'
import { completePrologue, isNewcomer } from '@/game/initiation'
import { INITIATION, WORLD_LEVELS, worldOfLevel, type World } from '@/game/levels/levels'
import {
  bossUnlocked,
  currentWorld,
  nextSlot,
  slotAfter,
  readProgress,
  useProgress,
  type Slot,
} from '@/game/progress'

const EffectsLab = lazy(() => import('@/lab/EffectsLab'))

// `?lab` en développement ; `#lab` là où la chaîne de requête n'est pas transmise (page publiée).
const isLab =
  new URLSearchParams(window.location.search).has('lab') || window.location.hash === '#lab'
// `?boss` / `#boss` : ouvre directement le boss final (testeurs).
const startsInBoss =
  new URLSearchParams(window.location.search).has('boss') || window.location.hash === '#boss'
// `?prologue` / `#prologue` : ouvre directement le prologue de l'initiation (testeurs).
const startsInPrologue =
  new URLSearchParams(window.location.search).has('prologue') ||
  window.location.hash === '#prologue'

/** Écrans de l'application : accueil, monde (choix du niveau), jeu (classique ou boss), inventaire, statistiques, réglages. */
type Screen = 'home' | 'world' | 'play' | 'inventory' | 'stats' | 'settings'

const SCREENS: readonly Screen[] = ['home', 'world', 'play', 'inventory', 'stats', 'settings']
const isScreen = (value: unknown): value is Screen => SCREENS.includes(value as Screen)

/** Entrée de l'historique : l'écran, et sa profondeur depuis l'accueil (0). */
interface HistoryEntry {
  screen?: unknown
  depth?: unknown
}
const depthOf = (entry: HistoryEntry | null) =>
  typeof entry?.depth === 'number' && entry.depth > 0 ? entry.depth : 0

/**
 * Écran courant, inscrit dans l'historique du navigateur : le geste « retour »
 * d'un téléphone remonte d'un écran (de la partie au monde, du monde à
 * l'accueil) au lieu de quitter le jeu.
 */
function useScreen(
  initial: Screen,
): [Screen, (next: Screen, options?: { replace?: boolean }) => void] {
  const [screen, setScreen] = useState<Screen>(initial)
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const state = event.state as HistoryEntry | null
      setScreen(isScreen(state?.screen) ? state.screen : 'home')
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  // `replace` : l'écran remplace le courant dans l'historique (des statistiques
  // vers une partie, « retour » ramène à l'accueil, pas aux statistiques).
  const go = useCallback((next: Screen, { replace = false }: { replace?: boolean } = {}) => {
    const state = window.history.state as HistoryEntry | null
    const depth = depthOf(state)
    if (next === 'home') {
      // Revenir sur l'entrée de l'accueil plutôt qu'en empiler une nouvelle.
      if (depth > 0) window.history.go(-depth)
      else setScreen('home')
      return
    }
    if (replace) window.history.replaceState({ screen: next, depth: Math.max(1, depth) }, '')
    else window.history.pushState({ screen: next, depth: depth + 1 }, '')
    setScreen(next)
  }, [])
  return [screen, go]
}

/** Première partie à jouer : la prochaine du monde, ou, tout maîtrisé, la dernière. */
const firstSlot = (): Slot =>
  nextSlot(readProgress()) ?? { levelIndex: WORLD_LEVELS.length - 1, game: 0 }

export default function App() {
  const [screen, go] = useScreen(startsInBoss ? 'play' : 'home')
  const [boss, setBoss] = useState(startsInBoss)
  const [slot, setSlot] = useState<Slot>(firstSlot)
  const progress = useProgress()
  // Monde ouvert à l'écran du monde, et dont on affronte le boss.
  const [world, setWorld] = useState<World>(() => currentWorld(readProgress()))
  // Bascule au clavier : l'interrupteur du nouvel écran reprend le focus.
  const [focusSwitch, setFocusSwitch] = useState(false)
  const goHome = useCallback(() => go('home'), [go])
  // Prologue de l'initiation (« Entraînement »), posé par-dessus l'écran en
  // cours ; achevé ou passé, il s'efface sur l'écran du monde d'initiation. Au
  // tout premier lancement, il s'ouvre d'emblée, parti du noir : le joueur ne
  // voit pas l'accueil avant lui.
  const [prologue, setPrologue] = useState<'fade' | 'black' | null>(() =>
    startsInBoss ? null : startsInPrologue ? 'fade' : isNewcomer() ? 'black' : null,
  )
  const openPrologue = () => setPrologue('fade')
  const finishPrologue = () => {
    completePrologue()
    setWorld(INITIATION)
    setBoss(false)
    if (screen !== 'world') go('world')
    setPrologue(null)
  }
  if (isLab) {
    return (
      <Suspense fallback={null}>
        <EffectsLab />
        <GrainOverlay />
      </Suspense>
    )
  }
  // En tête du HUD : retour à l'accueil, et bascule de mode, qui relance
  // l'écran. L'un comme l'autre abandonnent la partie en cours.
  const leading = (
    <>
      <HomeButton onClick={goHome} />
      <ModeSwitch
        checked={boss}
        autoFocus={focusSwitch}
        onCheckedChange={(next, { keyboard }) => {
          setBoss(next)
          setFocusSwitch(keyboard)
        }}
      />
    </>
  )
  // Après une victoire : la prochaine partie du monde (dans le même niveau, ou
  // le suivant, à partir de celui qui vient d'être joué), ou son boss quand
  // tout y est maîtrisé.
  const slotWorld = worldOfLevel(slot.levelIndex)
  const upcoming = slotAfter(progress, slot)
  const next: NextGame | null = upcoming
    ? {
        kind: upcoming.levelIndex === slot.levelIndex ? 'game' : 'level',
        go: () => setSlot(upcoming),
      }
    : bossUnlocked(progress, slotWorld)
      ? {
          kind: 'boss',
          go: () => {
            setWorld(slotWorld)
            setBoss(true)
          },
        }
      : null
  const playClassic = (target: Slot, options?: { replace?: boolean }) => {
    setSlot(target)
    setWorld(worldOfLevel(target.levelIndex))
    setBoss(false)
    go('play', options)
  }
  // Le jeu se joue à l'horizontale : en portrait, il invite à tourner l'appareil.
  return (
    <RotateGuard>
      <GrainOverlay />
      <div data-slot="app-screen" className="contents" inert={prologue !== null}>
        {screen === 'home' ? (
          <HomeScreen
            onPlay={() => {
              setWorld(currentWorld(readProgress()))
              go('world')
            }}
            onTraining={openPrologue}
            onInventory={() => go('inventory')}
            onStats={() => go('stats')}
            onSettings={() => go('settings')}
          />
        ) : screen === 'world' ? (
          <WorldScreen
            key={world.id}
            world={world}
            onWorldChange={setWorld}
            onBack={goHome}
            onPlay={(target) => playClassic(target)}
            onBoss={() => {
              setBoss(true)
              go('play')
            }}
            onPrologue={openPrologue}
          />
        ) : screen === 'settings' ? (
          <SettingsScreen onBack={goHome} />
        ) : screen === 'inventory' ? (
          <InventoryScreen onBack={goHome} />
        ) : screen === 'stats' ? (
          <StatsScreen
            onBack={goHome}
            // Seules les parties classiques nourrissent la carte du manche.
            onPlay={() => playClassic(firstSlot(), { replace: true })}
          />
        ) : boss ? (
          <BossScreen key={world.id} world={world} modeSwitch={leading} onHome={goHome} />
        ) : (
          // Un autre niveau remonte l'écran (et son moteur) ; une autre partie du même niveau, non.
          <GameScreen
            key={slot.levelIndex}
            levelIndex={slot.levelIndex}
            game={slot.game}
            games={WORLD_LEVELS[slot.levelIndex].games}
            next={next}
            modeSwitch={leading}
            onHome={goHome}
          />
        )}
      </div>
      <AnimatePresence>
        {prologue !== null && (
          <PrologueScreen key="prologue" fromBlack={prologue === 'black'} onDone={finishPrologue} />
        )}
      </AnimatePresence>
    </RotateGuard>
  )
}
