import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'

import { GrainOverlay } from '@/effects/GrainOverlay'
import { ArcadeScreen } from '@/components/arcade'
import { preloadGameBackdrop } from '@/components/game/backdrop'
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
import {
  CustomPracticeScreen,
  LearningBasicsScreen,
  TrainingCampScreen,
} from '@/components/training'
import { WorldScreen, type Celebration } from '@/components/world'
import { completePrologue, isNewcomer } from '@/game/initiation'
import { rememberPlayerLevel, type PlayerLevel } from '@/game/training'
import { stageIndexOf, WORLD_LEVELS, worldOfLevel, type World } from '@/game/levels/levels'
import {
  bossUnlocked,
  currentWorld,
  nextSlot,
  slotAfter,
  readProgress,
  useProgress,
  type Progress,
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
// `?arcade` / `#arcade` : ouvre directement une partie d'arcade (testeurs).
const startsInArcade =
  new URLSearchParams(window.location.search).has('arcade') || window.location.hash === '#arcade'

/**
 * Écrans de l'application : accueil, monde (choix du niveau), jeu (classique
 * ou boss), arcade, Training camp (son aiguillage, le Learning basics et
 * Custom practice), inventaire, statistiques, réglages.
 */
type Screen =
  | 'home'
  | 'world'
  | 'play'
  | 'arcade'
  | 'training'
  | 'basics'
  | 'practice'
  | 'inventory'
  | 'stats'
  | 'settings'

const SCREENS: readonly Screen[] = [
  'home',
  'world',
  'play',
  'arcade',
  'training',
  'basics',
  'practice',
  'inventory',
  'stats',
  'settings',
]

// `?training-camp`, `?learning-basics`, `?custom-practice` (ou `#…`) : ouvrent
// directement le Training camp, son parcours ou sa séance sur mesure (testeurs).
const TRAINING_HOOKS: ReadonlyArray<[string, Screen]> = [
  ['training-camp', 'training'],
  ['learning-basics', 'basics'],
  ['custom-practice', 'practice'],
]
const startsInTraining =
  TRAINING_HOOKS.find(
    ([hook]) =>
      new URLSearchParams(window.location.search).has(hook) || window.location.hash === `#${hook}`,
  )?.[1] ?? null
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
): [Screen, (next: Screen, options?: { replace?: boolean; up?: boolean }) => void] {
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
  // `up` : l'écran est celui d'où l'on vient (de la partie au monde) ; on
  // revient sur son entrée plutôt que d'en empiler une seconde.
  const go = useCallback(
    (next: Screen, { replace = false, up = false }: { replace?: boolean; up?: boolean } = {}) => {
      const state = window.history.state as HistoryEntry | null
      const depth = depthOf(state)
      if (next === 'home') {
        // Revenir sur l'entrée de l'accueil plutôt qu'en empiler une nouvelle.
        if (depth > 0) window.history.go(-depth)
        else setScreen('home')
        return
      }
      if (up && depth >= 2) window.history.back()
      else if (replace || up)
        window.history.replaceState({ screen: next, depth: Math.max(1, depth) }, '')
      else window.history.pushState({ screen: next, depth: depth + 1 }, '')
      setScreen(next)
    },
    [],
  )
  return [screen, go]
}

/** Première partie à jouer : la prochaine du monde, ou, tout maîtrisé, la dernière. */
const firstSlot = (): Slot =>
  nextSlot(readProgress()) ?? { levelIndex: WORLD_LEVELS.length - 1, game: 0 }

export default function App() {
  const [screen, go] = useScreen(
    startsInBoss ? 'play' : startsInArcade ? 'arcade' : (startsInTraining ?? 'home'),
  )
  const [boss, setBoss] = useState(startsInBoss)
  const [slot, setSlot] = useState<Slot>(firstSlot)
  const progress = useProgress()
  // Monde ouvert à l'écran du monde, et dont on affronte le boss.
  const [world, setWorld] = useState<World>(() => currentWorld(readProgress()))
  // Écrans de sélection : « Jouer » ramène au dernier monde ouvert, chacun sur
  // la page où le joueur l'avait laissé (ou celle du niveau qu'il jouait).
  const [browsed, setBrowsed] = useState(false)
  const [pages, setPages] = useState<Readonly<Record<string, number>>>({})
  const keepPage = (target: World, page: number) =>
    setPages((current) => ({ ...current, [target.id]: page }))
  // Suite d'une victoire, mise en scène à l'écran du monde (voir `Celebration`) ;
  // la progression d'avant la partie en est le point de départ.
  const [celebration, setCelebration] = useState<Celebration | null>(null)
  const [progressBefore, setProgressBefore] = useState<Progress | null>(null)
  // Bascule au clavier : l'interrupteur du nouvel écran reprend le focus.
  const [focusSwitch, setFocusSwitch] = useState(false)
  const goHome = useCallback(() => go('home'), [go])
  // Décor des parties : chargé et décodé au repos, prêt avant la première partie.
  useEffect(() => preloadGameBackdrop(), [])
  // Prologue de l'initiation, posé par-dessus l'écran en cours ; achevé ou
  // passé, il demande son niveau au joueur et s'efface sur le Learning basics
  // (débutant) ou l'accueil (intermédiaire). Au tout premier lancement, il
  // s'ouvre d'emblée, parti du noir : le joueur ne voit pas l'accueil avant lui.
  const [prologue, setPrologue] = useState<'fade' | 'black' | null>(() =>
    startsInBoss || startsInArcade || startsInTraining
      ? null
      : startsInPrologue
        ? 'fade'
        : isNewcomer()
          ? 'black'
          : null,
  )
  const openPrologue = () => setPrologue('fade')
  const finishPrologue = (level: PlayerLevel) => {
    completePrologue()
    rememberPlayerLevel(level)
    setCelebration(null)
    setBoss(false)
    if (level === 'beginner') {
      if (screen !== 'basics') go('basics')
    } else {
      // Intermédiaire : l'accueil ; « Jouer » ouvrira le monde en cours.
      go('home')
    }
    setPrologue(null)
  }
  const openTraining = () => go('training', { up: screen === 'basics' || screen === 'practice' })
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
  // Après une victoire, « Suivant » revient à l'écran du monde, sur l'étape de
  // la prochaine partie (dans le même niveau, ou le suivant, à partir de celui
  // qui vient d'être joué), ou sur son boss quand tout y est maîtrisé.
  const slotWorld = worldOfLevel(slot.levelIndex)
  const upcoming = slotAfter(progress, slot)
  const next: NextGame | null =
    upcoming || bossUnlocked(progress, slotWorld)
      ? {
          go: () => {
            setWorld(slotWorld)
            setBrowsed(true)
            // L'écran s'ouvre sur l'étape du niveau gagné ; la mise en scène
            // tourne ensuite la page vers la prochaine partie s'il le faut.
            keepPage(slotWorld, stageIndexOf(slot.levelIndex))
            setCelebration({ before: progressBefore ?? progress, won: slot, next: upcoming })
            go('world', { up: true })
          },
        }
      : null
  const playClassic = (target: Slot, options?: { replace?: boolean }) => {
    const targetWorld = worldOfLevel(target.levelIndex)
    setSlot(target)
    setWorld(targetWorld)
    setBrowsed(true)
    keepPage(targetWorld, stageIndexOf(target.levelIndex))
    setCelebration(null)
    setProgressBefore(readProgress())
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
              // Première visite : le monde en cours ; ensuite, le dernier ouvert.
              if (!browsed) setWorld(currentWorld(readProgress()))
              setBrowsed(true)
              setCelebration(null)
              go('world')
            }}
            onArcade={() => go('arcade')}
            onTraining={() => go('training')}
            onInventory={() => go('inventory')}
            onStats={() => go('stats')}
            onSettings={() => go('settings')}
          />
        ) : screen === 'world' ? (
          <WorldScreen
            key={world.id}
            world={world}
            onWorldChange={(next) => {
              setCelebration(null)
              setWorld(next)
            }}
            onBack={goHome}
            onPlay={(target) => playClassic(target)}
            onBoss={() => {
              keepPage(world, world.stages.length)
              setBoss(true)
              go('play')
            }}
            onPrologue={openPrologue}
            initialPage={pages[world.id]}
            onPageChange={(page) => keepPage(world, page)}
            celebration={celebration}
          />
        ) : screen === 'arcade' ? (
          // Hors du monde : ni bascule vers le boss, ni « Suivant ».
          <ArcadeScreen leading={<HomeButton onClick={goHome} />} onHome={goHome} />
        ) : screen === 'training' ? (
          <TrainingCampScreen
            onBack={goHome}
            onBasics={() => go('basics')}
            onPractice={() => go('practice')}
          />
        ) : screen === 'basics' ? (
          <LearningBasicsScreen
            onBack={openTraining}
            onHome={goHome}
            onPractice={() => go('practice', { replace: true })}
          />
        ) : screen === 'practice' ? (
          <CustomPracticeScreen onBack={openTraining} onHome={goHome} />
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
