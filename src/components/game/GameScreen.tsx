import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'

import { RevealLayer } from '@/effects'
import { ARCADE_LEVEL_INDEX } from '@/game/arcade'
import { ComboAura, useAuraTuning } from '@/effects/ambient'
import { gameCoinKey, useCoinReward, useWallet } from '@/game/coins'
import { GUARDIAN_RULES, HERO_RULES, ITEM_RULES, SCALE_RULES, TRIAD_RULES } from '@/game/config'
import { rateGame } from '@/game/engine/rating'
import { coinShareOf, worldOfLevel, type LevelConfig } from '@/game/levels/levels'
import { guardianBeaten, readProgress, rememberWin, useProgress } from '@/game/progress'
import { hintOpacityAt, rememberHint, useHints } from '@/game/initiation'
import { noteWindowFor } from '@/game/engine/modifiers'
import { isNightmareNote } from '@/game/engine/hero'
import { heroPerksFor, selectedHero } from '@/game/heroes'
import { comboTier, endScreenAt } from '@/game/engine/selectors'
import type { GameState, GuessResult } from '@/game/engine/types'
import { useGame } from '@/game/engine/useGame'
import { useTriadRing } from '@/game/engine/useTriadRing'
import { useGameSounds } from '@/audio'
import { CONSUMABLES, consumeArmed, isArmed, perksFor, revealMsFor, spendArmed } from '@/game/items'
import {
  answerOf,
  boardPositions,
  partitionPositions,
  readStats,
  rememberAnswer,
} from '@/game/stats'
import { createNeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { useKeyboardControls } from '@/game/input/useKeyboardControls'
import type { PitchClass } from '@/game/music/notes'
import { requestLandscape } from '@/lib/landscape'
import { cn } from '@/lib/utils'
import { AssistBanner } from './AssistBanner'
import { GAME_BACKDROP_CLASS } from './backdrop'
import type { LevelRule } from './level-rules'
import { Fretboard, type FretboardGhost } from './fretboard'
import { NoteNamesLayer } from './fretboard/NoteNamesLayer'
import { LevelHud } from './hud'
import { LootBanner } from './LootBanner'
import { useAutoSuspend, usePortraitBlocked } from './orientation'
import { LevelOverlay, PauseOverlay } from './overlays'
import { Piano, type PianoFeedback } from './piano'
import { StartCountdown } from './StartCountdown'
import { ReviveIntro } from './ReviveIntro'
import { ScaleBanner } from './ScaleBanner'
import { ScaleReward } from './ScaleReward'
import { ScorePopLayer } from './score-pops'
import { TriadBanner } from './TriadBanner'
import { TunerBanner } from './TunerBanner'
import { TriadIntro } from './TriadIntro'
import { useBoardFit } from './useBoardFit'
import { useBoardImpact } from './useBoardImpact'
import type { VioletOrbTarget } from './violet-orbs'

const NO_GHOSTS: readonly FretboardGhost[] = []
const NO_VIOLET: readonly VioletOrbTarget[] = []

/**
 * Orbe des notes violettes : chargée à part, et seulement avec les héros qui en
 * font apparaître (Nightmares Bearer, Aura Crusher), dès l'écran de jeu, avant le
 * décompte.
 */
const VioletOrbLayer = lazy(() =>
  import('./VioletOrbLayer').then((module) => ({ default: module.VioletOrbLayer })),
)

/**
 * Aura Crusher : la réponse d'une note double, rapportée à sa voisine (même
 * issue, même temps), pour la révéler et la compter à son tour.
 */
function pairOf(result: GuessResult): GuessResult {
  const { pair, ...challenge } = result.challenge
  return pair ? { ...result, challenge: { ...challenge, ...pair } } : result
}
const NO_QUEUE: GameState['queue'] = []

/**
 * Parcours de gamme : le manche (point à deviner, notes en filigrane) troque
 * le vert de la triade contre les couleurs du parcours, violettes avec Nail
 * Butcher (`--scale-run`, voir `src/theme/tokens.css`).
 */
const SCALE_RUN_BOARD = {
  '--triad': 'var(--scale-run)',
  '--triad-foreground': 'var(--scale-run-foreground)',
  '--triad-glow': 'var(--scale-run-glow)',
} as CSSProperties

/**
 * Suite d'une partie gagnée (« Suivant ») : l'écran du monde, ouvert sur
 * l'étape de la prochaine partie (ou sur le boss), sa carte prête à lancer.
 */
export interface NextGame {
  go: () => void
}

/**
 * Partie d'arcade : un niveau hors du monde, calé sur le temps de réaction
 * moyen du joueur (voir `@/game/arcade`). Elle ne compte ni pour la
 * progression ni pour les étoiles des niveaux, mais nourrit l'écran
 * Statistiques et paie ses pièces en entier.
 */
export interface ArcadeGame {
  level: LevelConfig
  /** Règles annoncées sur le panneau de départ, avant celles du niveau (l'allure visée). */
  rules: readonly LevelRule[]
  /**
   * « Rejouer » et « Réessayer » : une nouvelle partie, recalée sur la moyenne
   * que la précédente vient de nourrir (l'écran se remonte sur un autre niveau).
   */
  onReplay: () => void
  /** Nature de la partie (`arcade` par défaut) : elle regroupe ses réponses et ses pièces. */
  kind?: string
  /** `false` : la partie ne paie aucune pièce (Custom practice). */
  coins?: boolean
  /** Lancée dès l'écran monté : la modale de réglages a tenu lieu de panneau de départ. */
  autoStart?: boolean
  /** Retour aux réglages de la séance, proposé sur l'écran de fin. */
  onSettings?: () => void
}

export interface GameScreenProps {
  /** Niveau joué (index dans `LEVELS`) ; l'écran se remonte pour en changer. */
  levelIndex?: number
  /** Rang de la partie dans son niveau (à partir de 0), et parties qu'il compte. */
  game?: number
  games?: number
  /** Suite proposée après une victoire ; `null` : rejouer seulement. */
  next?: NextGame | null
  /** Interrupteur de mode, posé en tête du HUD. */
  modeSwitch?: ReactNode
  /** Retour à l'accueil, proposé à la fin de la partie. */
  onHome?: () => void
  /** Arcade : la partie se joue sur son niveau, à la place de celui de `levelIndex`. */
  arcade?: ArcadeGame
  className?: string
}

/**
 * Écran de jeu : assemble HUD, manche, piano, révélations et overlays.
 * Toute la logique vit dans `useGame` ; ce composant ne fait que du câblage.
 */
export function GameScreen({
  levelIndex = 0,
  game: gameIndex = 0,
  games,
  next = null,
  modeSwitch,
  onHome,
  arcade,
  className,
}: GameScreenProps) {
  const game = useGame(
    arcade
      ? { initialLevel: ARCADE_LEVEL_INDEX, level: arcade.level }
      : { initialLevel: levelIndex },
  )
  const inArcade = arcade !== undefined
  const { state } = game
  const { level } = state
  // Le rang de la partie suit le titre du niveau : bref dans le bandeau, en toutes lettres sur les panneaux.
  // Un niveau d'une seule partie n'a pas de rang à montrer.
  const ranked = games !== undefined && games > 1
  const hudTitle = ranked ? `${level.title} · ${gameIndex + 1}/${games}` : level.title
  const panelTitle = ranked ? `${level.title} · partie ${gameIndex + 1} sur ${games}` : level.title
  const layout = useMemo(() => createNeckLayout({ tuning: game.tuning }), [game.tuning])
  const playing = state.phase === 'playing'

  // L'écran de fin attend que la dernière révélation ait pu être lue.
  const overlayAt = endScreenAt(state)
  const [overlayShownFor, setOverlayShownFor] = useState<number | null>(null)
  useEffect(() => {
    const endedAt = state.endedAt
    if (overlayAt === null || endedAt === null || overlayAt <= endedAt) return
    const timer = window.setTimeout(
      () => setOverlayShownFor(endedAt),
      Math.max(0, overlayAt - performance.now()),
    )
    return () => window.clearTimeout(timer)
  }, [overlayAt, state.endedAt])
  const overlayVisible =
    overlayAt === null || overlayAt === state.endedAt || overlayShownFor === state.endedAt

  // Objets du joueur : ses améliorations agissent sur chaque partie ; les
  // consommables activés, sur la prochaine seulement (voir `startGame`). Les
  // lampes en surchauffe multiplient le score affiché et ses pièces ; les
  // étoiles, elles, se jugent sur le score de base.
  const { inventory } = useWallet()
  const [scoreBoost, setScoreBoost] = useState(1)

  // Identifiant de la partie en cours : il regroupe ses réponses sur la carte
  // du manche et garantit qu'elle ne crédite ses pièces qu'une fois.
  const gameKey =
    state.startedAt === null
      ? null
      : gameCoinKey(
          inArcade ? (arcade.kind ?? 'arcade') : `classic:${state.levelIndex}`,
          state.startedAt,
        )
  // Custom practice : ses réponses nourrissent les statistiques, mais elle ne paie rien.
  const paid = arcade?.coins !== false

  // Pièces : la partie finie, son score converti et la prime de ses étoiles
  // créditent le portefeuille, une seule fois par partie.
  const ended = state.phase === 'won' || state.phase === 'lost'
  // Gardien : sa première victoire paie une prime ; déjà vaincu, son butin est
  // remporté, et une victoire ne verse plus que les pièces du score, sans
  // prime ni d'étoiles ni de gardien. Fixé au départ de la partie : la victoire
  // qui le fait tomber garde la sienne.
  const [guardianLoot, setGuardianLoot] = useState<'first' | 'claimed' | null>(null)
  const coins = useCoinReward(ended && paid ? gameKey : null, {
    score: state.score * scoreBoost,
    stars: state.phase === 'won' ? rateGame(state).stars : 0,
    guardian: state.phase === 'won' && guardianLoot === 'first' ? GUARDIAN_RULES.bonusCoins : 0,
    claimed: state.phase === 'won' && guardianLoot === 'claimed',
    // Répit : les pièces du score sont multipliées.
    multiplier: level.modifiers?.coinMultiplier ?? 1,
    // Initiation : la moitié seulement ; l'arcade, hors du monde, paie en entier.
    share: inArcade ? 1 : coinShareOf(worldOfLevel(state.levelIndex)),
  })
  // Avant la partie, le panneau de départ dit si le butin du gardien est déjà remporté.
  const progress = useProgress()
  const looted = guardianBeaten(progress, level, gameIndex)

  // Partie suspendue (écran en portrait, page quittée) : tout attend la reprise.
  const suspended = state.suspendedAt !== null
  const blocked = usePortraitBlocked()
  const live = state.phase === 'starting' || state.phase === 'playing'
  useAutoSuspend(live && !suspended, game.suspend)

  // Lancer ou reprendre, d'un geste du joueur : sur écran tactile, le jeu passe
  // en plein écran, verrouillé en paysage quand l'appareil le permet.
  const startGame = () => {
    void requestLandscape()
    const used = consumeArmed(['lamps', 'partition', 'strings', 'beer', 'echo'])
    setScoreBoost(used.includes('lamps') ? ITEM_RULES.lamps.scoreMultiplier : 1)
    // Partition : les cases les plus fragiles du joueur, dans le périmètre du niveau.
    const board = boardPositions([state.level])
    const partition = used.includes('partition')
      ? partitionPositions(readStats(), board, ITEM_RULES.partition.notes)
      : []
    // Points faibles, angles morts : les notes tombent dans les cases les plus
    // fragiles du joueur (jamais jouées comprises), sans rien doubler.
    const focusRule = level.modifiers?.focus
    const focus = focusRule
      ? partitionPositions(
          readStats(),
          board,
          'share' in focusRule ? Math.round(board.length * focusRule.share) : focusRule.count,
        )
      : []
    if (level.guardian) {
      setGuardianLoot(guardianBeaten(readProgress(), level, gameIndex) ? 'claimed' : 'first')
    } else setGuardianLoot(null)
    const perks = perksFor(inventory)
    // Héros choisi dans l'inventaire (s'il est toujours débloqué).
    const hero = heroPerksFor(selectedHero(readProgress()), level, readStats())
    game.start({
      ...perks,
      ...hero,
      // Médiator neuf : il veille sur la partie, et ne se consume que s'il sert.
      revive: isArmed(inventory, 'pick'),
      revealMs: revealMsFor(inventory, used.includes('strings')),
      triadChance: used.includes('beer') ? ITEM_RULES.beer.triadChanceMultiplier : 1,
      echo: used.includes('echo'),
      // Répit : le combo dure plus longtemps, en plus des amplis.
      comboBonusMs: perks.comboBonusMs + (level.modifiers?.comboBonusMs ?? 0),
      partition,
      focus,
      // Butin : tout consommable qui n'agit pas déjà sur la partie peut tomber,
      // et s'applique aussitôt remporté (sans passer par l'inventaire).
      loot: {
        pool: CONSUMABLES.map((item) => item.id).filter(
          (id) => !used.includes(id) && !(id === 'pick' && isArmed(inventory, 'pick')),
        ),
        partition: partitionPositions(readStats(), board, ITEM_RULES.partition.notes),
        revealMs: revealMsFor(inventory, true),
      },
    })
  }
  // Cordes neuves : déclenchées au premier danger (voir `revealStrings`), elles
  // nomment chaque note `revealMs` ms de jeu ; pauses et suspensions les prolongent d'autant.
  const { revealMs } = state.perks
  const { startedAt, pausedAt, pausedMs, revealFromMs } = state
  // Clé de la révélation achevée : la partie et l'instant de son déclenchement.
  const revealKey = `${startedAt}:${revealFromMs}`
  const [revealOverFor, setRevealOverFor] = useState<string | null>(null)
  const revealRunning = playing && !suspended && pausedAt === null
  useEffect(() => {
    if (!revealRunning || revealFromMs === null || startedAt === null) return
    const timer = window.setTimeout(
      () => setRevealOverFor(`${startedAt}:${revealFromMs}`),
      Math.max(0, startedAt + pausedMs + revealFromMs + revealMs - performance.now()),
    )
    return () => window.clearTimeout(timer)
  }, [revealRunning, revealMs, revealFromMs, startedAt, pausedMs])
  const revealing = playing && !suspended && revealFromMs !== null && revealOverFor !== revealKey

  // Médiator neuf : quand il relève le joueur, un exemplaire quitte la réserve
  // (une seule fois par partie, même si l'effet est rejoué).
  const spentFor = useRef<string | null>(null)
  useEffect(() => {
    if (!state.revived || !gameKey || spentFor.current === gameKey) return
    spentFor.current = gameKey
    spendArmed('pick')
  }, [state.revived, gameKey])

  // Suite proposée sur l'écran de victoire : retour à la sélection, à l'étape de la prochaine partie.
  const nextAction = next && { label: 'Suivant', onClick: next.go }

  // Progression dans le monde : une partie gagnée retient ses étoiles (la meilleure note reste).
  // L'arcade, hors du monde, n'en retient aucune.
  const winStars = state.phase === 'won' && !inArcade ? rateGame(state).stars : null
  useEffect(() => {
    if (winStars !== null) rememberWin(level.id, gameIndex, winStars)
  }, [winStars, level.id, gameIndex, state.endedAt])

  // Rejouer : la même partie, ou, en arcade, une nouvelle, recalée sur la moyenne.
  const replay = arcade?.onReplay ?? startGame

  // Custom practice : la séance se lance dès l'écran monté (une fois, même en
  // double montage de développement), le geste du joueur encore tout frais.
  const autoStarted = useRef(false)
  const startRef = useRef(startGame)
  useEffect(() => {
    startRef.current = startGame
  })
  const autoStart = arcade?.autoStart === true
  useEffect(() => {
    if (!autoStart || autoStarted.current) return
    autoStarted.current = true
    startRef.current()
  }, [autoStart])

  const resumeGame = () => {
    void requestLandscape()
    game.resume()
  }

  const confirm = () => {
    if (blocked) return
    if (suspended) return resumeGame()
    if (!overlayVisible) return
    if (state.phase === 'ready') startGame()
    else if (state.phase === 'lost') replay()
    else if (state.phase === 'won') {
      if (nextAction) nextAction.onClick()
      else replay()
    }
  }

  const [nudge, setNudge] = useState<{ id: number; pc: PitchClass } | null>(null)
  const nudgeId = useRef(0)

  const { sharpMode, pressed } = useKeyboardControls({
    onNote: game.guess,
    onNoSharp: (pc) => setNudge({ id: ++nudgeId.current, pc }),
    onConfirm: confirm,
  })

  const feedback = useMemo<PianoFeedback | null>(() => {
    const result = state.lastResult
    if (!result) return null
    return {
      id: result.id,
      guess: result.guess,
      answer: result.challenge.pc,
      correct: result.correct,
    }
  }, [state.lastResult])

  // Anneau de la note de triade en cours : il pilote l'anneau du manche et la pastille « ×2 ».
  const ringRunning = useTriadRing(state)
  const noteWindow = noteWindowFor(state)
  // Notes violettes (case fragile de Nightmares Bearer, note double d'Aura
  // Crusher) : l'orbe tourbillonnante les nimbe, glissée sous la note. Sans
  // WebGL, l'ancien halo violet revient.
  const violetHero = state.perks.hero === 'nightmares-bearer' || state.perks.hero === 'aura-crusher'
  // Deux orbes par note violette : la suivante peut paraître pendant que la
  // précédente explose encore (une note double en compte deux).
  const orbCapacity = state.perks.hero === 'aura-crusher' ? 4 : 2
  const [orbUnsupported, setOrbUnsupported] = useState(false)
  // En pause, la note à deviner se cache : pas question de la chercher à loisir.
  const marker =
    playing && !suspended && !state.locked && state.challenge
      ? {
          id: state.challenge.id,
          stringIndex: state.challenge.stringIndex,
          fret: state.challenge.fret,
          heart: state.challenge.heart === true,
          loot: state.challenge.loot,
          // Aura Crusher : note double, sa voisine reliée ; l'onde d'une touche déjà jouée.
          ...(state.challenge.pair
            ? {
                pair: state.challenge.pair,
                ...(state.pairHalf
                  ? {
                      pairTouch: {
                        which:
                          state.pairHalf.pc === state.challenge.pc
                            ? ('main' as const)
                            : ('pair' as const),
                        at: state.pairHalf.at,
                        windowMs: HERO_RULES.auraCrusher.windowMs,
                      },
                    }
                  : {}),
              }
            : {}),
          // Triade et parcours de gamme : même langage visuel, vert acide (le
          // parcours vire au violet des boss avec Nail Butcher, voir `SCALE_RUN_BOARD`).
          variant: state.challenge.assist
            ? ('assist' as const)
            : state.challenge.triad || state.challenge.scale
              ? ('triad' as const)
              : (state.challenge.pair || isNightmareNote(state.perks, state.challenge)) &&
                  orbUnsupported
                ? ('boss' as const)
                : ('default' as const),
          // Chaque note de la triade, à son tour, égrène son délai autour du point ;
          // l'anneau vide passe au gris : le « ×2 » est perdu pour cette note.
          ...(state.challenge.triad && state.triad
            ? {
                countdownMs: TRIAD_RULES.fastReactionMs,
                countdownEndsAt: (state.challengeShownAt ?? 0) + TRIAD_RULES.fastReactionMs,
                countdownSpent: !ringRunning,
              }
            : // Note du parcours de gamme : le même anneau ; vide, la note est manquée.
              state.challenge.scale && state.scaleRun
              ? {
                  countdownMs: SCALE_RULES.noteMs,
                  countdownEndsAt: (state.challengeShownAt ?? 0) + SCALE_RULES.noteMs,
                }
              : // Anneau : chaque note ordinaire a son délai ; vide, elle est manquée.
                // Celui d'un gardien, rouge pourpre, se distingue des anneaux bonus.
                noteWindow !== null && !state.challenge.assist
                ? {
                    countdownMs: noteWindow,
                    countdownEndsAt: (state.challengeShownAt ?? 0) + noteWindow,
                    countdownTone: state.level.guardian
                      ? ('guardian' as const)
                      : ('bonus' as const),
                  }
                : {}),
        }
      : null

  // Notes en filigrane. Triade : celles pas encore demandées (pendant une
  // révélation, `locked`, la suivante attend encore son tour). Parcours de
  // gamme : toute la forme, sauf la note à deviner ; elle se dessine du grave
  // à l'aigu à son ouverture, puis chaque note jouée prend sa couleur.
  const triad = playing ? state.triad : null
  const run = playing ? state.scaleRun : null
  const locked = state.locked
  const queue = playing ? state.queue : NO_QUEUE
  const ghosts = useMemo<readonly FretboardGhost[]>(() => {
    if (run) {
      const drawing = run.outcomes.length === 0 && locked
      return run.notes.flatMap((note, i) => {
        if (i === run.step && !locked) return []
        const outcome = run.outcomes[i]
        return [
          {
            key: `${note.stringIndex}:${note.fret}`,
            stringIndex: note.stringIndex,
            fret: note.fret,
            tone: outcome ?? (run.accents.includes(i) ? 'triad' : 'plain'),
            delay: drawing ? i * 0.07 : 0,
          },
        ]
      })
    }
    // Grappe (Flesh Sacrificer) : les notes qui suivent attendent en filigrane,
    // nimbées du violet des boss.
    if (!triad && queue.length > 0) {
      return queue.map((note) => ({
        key: `${note.stringIndex}:${note.fret}`,
        stringIndex: note.stringIndex,
        fret: note.fret,
        tone: 'cluster' as const,
      }))
    }
    if (!triad) return NO_GHOSTS
    return triad.notes.slice(locked ? triad.step : triad.step + 1).map((note) => ({
      key: `${note.stringIndex}:${note.fret}`,
      stringIndex: note.stringIndex,
      fret: note.fret,
      tone: 'triad' as const,
    }))
  }, [run, triad, locked, queue])

  // Carte du manche (écran Statistiques) : chaque réponse est retenue avec sa
  // partie, dont seules les dernières comptent.
  useEffect(
    () =>
      game.events.on('guess', (result) => {
        const answer = answerOf(result)
        if (answer && gameKey) rememberAnswer(gameKey, answer)
        // Aura Crusher : la voisine d'une note double compte aussi pour sa case.
        const partner = result.challenge.pair ? answerOf(pairOf(result)) : null
        if (partner && gameKey) rememberAnswer(gameKey, partner)
      }),
    [game.events, gameKey],
  )

  // Initiation : chaque réponse règle le nom de sa case, qui s'estompe à mesure
  // des réussites et revient après deux erreurs.
  const nameHints = level.nameHints === true
  useEffect(
    () =>
      nameHints
        ? game.events.on('guess', ({ challenge, correct }) =>
            rememberHint(challenge.stringIndex, challenge.fret, correct),
          )
        : undefined,
    [game.events, nameHints],
  )
  const hints = useHints()

  // Impact physique du manche, à chaque tentative.
  const { ref: boardRef, impact } = useBoardImpact()
  useEffect(
    () => game.events.on('guess', (result) => impact(result.correct)),
    [game.events, impact],
  )
  const {
    mainRef,
    pianoRef,
    maxWidth: boardMaxWidth,
  } = useBoardFit(layout.viewBox.width / layout.viewBox.height)

  // L'aura du combo passe sous les révélations, et les points jaillissent par-dessus.
  // Sur un gardien, elle s'enflamme avec le combo ; elle garde sa couleur le
  // temps de s'éteindre.
  const comboActive = playing && state.combo !== null
  const tier = playing ? comboTier(state) : null
  // Son : la case sonne sur une bonne réponse, la corde s'étouffe sur une erreur ;
  // une nappe tient l'accord du fil harmonique tant que la partie se joue, et
  // combo comme coup critique ont leur effet.
  useGameSounds(game.events, game.tuning, playing && !suspended, tier)
  const [auraTier, setAuraTier] = useState<'combo' | 'fire'>('combo')
  if (tier && tier !== auraTier) setAuraTier(tier)
  // Réglages du code, retouchés dans le lab le cas échéant.
  const auraTuning = useAuraTuning()
  const auraConfig = auraTier === 'fire' ? auraTuning.fire : auraTuning.combo
  const markerKey = marker && `${marker.stringIndex}:${marker.fret}`
  const hinted = marker !== null && state.challenge?.hint === true
  // Initiation : le nom de la note à trouver, à l'opacité que lui laissent les réussites.
  const nameHint = nameHints && markerKey !== null ? hintOpacityAt(hints, markerKey) : 0
  // Nom de la note à trouver, sur sa case : en entier pendant les cordes neuves
  // et pour la case fragile d'Hope Smasher (dans le violet des boss), estompé
  // selon l'initiation sinon.
  const nameTarget = marker ? state.challenge : null
  const nameOpacity = revealing || hinted ? 1 : nameHint
  const sanity = state.perks.hero === 'eater-of-sanity'
  // Les notes violettes en attente (case fragile, note double et sa voisine), que
  // l'orbe nimbe ; trouvées, elles la font exploser.
  const violetNote =
    violetHero &&
    marker !== null &&
    state.challenge !== null &&
    (state.challenge.pair !== undefined || isNightmareNote(state.perks, state.challenge))
  const violetId = violetNote ? (marker?.id ?? null) : null
  const violetString = marker?.stringIndex ?? 0
  const violetFret = marker?.fret ?? 1
  const pairString = violetNote ? (marker?.pair?.stringIndex ?? null) : null
  const pairFret = violetNote ? (marker?.pair?.fret ?? null) : null
  const violetTargets = useMemo<readonly VioletOrbTarget[]>(() => {
    if (violetId === null) return NO_VIOLET
    const main = { key: `${violetId}`, id: violetId, stringIndex: violetString, fret: violetFret }
    return pairString === null || pairFret === null
      ? [main]
      : [main, { key: `${violetId}:pair`, id: violetId, stringIndex: pairString, fret: pairFret }]
  }, [violetId, violetString, violetFret, pairString, pairFret])
  const underlay = useCallback(
    (projection: BoardProjection) => (
      <Suspense fallback={null}>
        <VioletOrbLayer
          layout={layout}
          projection={projection}
          targets={violetTargets}
          capacity={orbCapacity}
          result={state.lastResult}
          onUnsupported={setOrbUnsupported}
        />
      </Suspense>
    ),
    [layout, violetTargets, orbCapacity, state.lastResult, setOrbUnsupported],
  )
  const pairResult = useMemo(
    () => (state.lastResult?.challenge.pair ? pairOf(state.lastResult) : null),
    [state.lastResult],
  )
  const overlay = useCallback(
    (projection: BoardProjection) => (
      <>
        <ComboAura
          active={comboActive}
          layout={layout}
          projection={projection}
          config={auraConfig}
        />
        {/* Cordes neuves, case fragile d'Hope Smasher, initiation : le nom de la note à trouver. */}
        <NoteNamesLayer
          visible={nameOpacity > 0}
          layout={layout}
          projection={projection}
          target={nameTarget}
          opacity={nameOpacity}
          {...(hinted ? { color: 'var(--boss-violet)', ink: 'var(--boss-violet-ink)' } : {})}
        />
        <RevealLayer result={state.lastResult} layout={layout} projection={projection} />
        {/* Aura Crusher : la voisine d'une note double se révèle avec elle. */}
        <RevealLayer result={pairResult} layout={layout} projection={projection} />
        <ScorePopLayer
          result={state.lastResult}
          layout={layout}
          projection={projection}
          boost={scoreBoost}
          sanity={sanity}
        />
      </>
    ),
    [
      comboActive,
      auraConfig,
      state.lastResult,
      layout,
      scoreBoost,
      nameTarget,
      nameOpacity,
      hinted,
      sanity,
      pairResult,
    ],
  )

  return (
    <div
      data-slot="game-screen"
      data-hero={state.perks.hero === 'none' ? undefined : state.perks.hero}
      className={cn(GAME_BACKDROP_CLASS, 'flex h-dvh flex-col overflow-hidden', className)}
    >
      <LevelHud
        state={state}
        triadBoost={ringRunning}
        scoreBoost={scoreBoost}
        leading={modeSwitch}
        title={hudTitle}
        className="shrink-0"
      />
      <main
        ref={mainRef}
        data-slot="game-stage"
        className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-[clamp(1rem,6vh,4.5rem)] px-4 pt-2 pb-[clamp(0.75rem,3vh,1.5rem)]"
      >
        <div
          ref={boardRef}
          data-slot="game-board"
          data-combo={tier ?? undefined}
          className="relative w-full"
          style={
            run ? { maxWidth: boardMaxWidth, ...SCALE_RUN_BOARD } : { maxWidth: boardMaxWidth }
          }
        >
          <Fretboard
            layout={layout}
            marker={marker}
            ghosts={ghosts}
            overlay={overlay}
            // Monté dès l'écran de jeu : les shaders de l'orbe se compilent avant le décompte.
            underlay={violetHero ? underlay : undefined}
          />
          <StartCountdown state={state} />
        </div>
        {/* Hors partie, le piano sort du parcours clavier et de l'arbre d'accessibilité. */}
        <div ref={pianoRef} data-slot="game-piano" className="w-full" inert={!playing || suspended}>
          <Piano
            onPress={game.guess}
            pressed={pressed}
            sharpMode={sharpMode}
            feedback={feedback}
            nudge={nudge}
            disabled={!playing || suspended}
          />
        </div>
        {/* Annonces empilées au-dessus du manche : deux peuvent se croiser sans se masquer. */}
        <div
          data-slot="stage-banners"
          className="pointer-events-none absolute top-2 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5 short:top-0.5 short:gap-1"
        >
          <AssistBanner assist={playing ? state.assist : null} />
          <TunerBanner challenge={playing ? state.challenge : null} />
          <LootBanner result={playing ? state.lastResult : null} />
          <TriadBanner outcome={playing ? state.lastTriad : null} />
          <ScaleBanner outcome={playing ? state.lastScaleRun : null} scoreBoost={scoreBoost} />
        </div>
        {/* Annonce d'une triade : la partie est en pause le temps qu'elle passe. */}
        <TriadIntro intro={playing ? state.triadIntro : null} suspended={suspended} />
        {/* Parcours de gamme sans faute : le supplément s'abat sur le manche, partie en pause. */}
        <ScaleReward
          reward={playing ? state.scaleReward : null}
          suspended={suspended}
          scoreBoost={scoreBoost}
        />
        {/* Médiator neuf : la résurrection s'annonce, partie en pause. */}
        <ReviveIntro revival={playing ? state.revival : null} />
        <LevelOverlay
          state={state}
          visible={overlayVisible}
          coins={coins}
          looted={looted}
          scoreBoost={scoreBoost}
          title={panelTitle}
          rules={arcade?.rules}
          next={nextAction}
          onStart={state.phase === 'ready' ? startGame : replay}
          onHome={onHome}
          onSettings={arcade?.onSettings}
        />
        <PauseOverlay open={suspended} onResume={resumeGame} />
      </main>
    </div>
  )
}
