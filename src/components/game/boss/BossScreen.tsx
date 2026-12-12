import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { playCritical, playVictory, useComboSounds } from '@/audio'
import { useFightMusic } from '@/audio/music'
import { Fretboard } from '@/components/game/fretboard'
import { LootBanner } from '@/components/game/LootBanner'
import { NoteNamesLayer } from '@/components/game/fretboard/NoteNamesLayer'
import { ReviveIntro } from '@/components/game/ReviveIntro'
import { useAutoSuspend, usePortraitBlocked } from '@/components/game/orientation'
import { PauseOverlay } from '@/components/game/overlays'
import { Piano, type PianoFeedback } from '@/components/game/piano'
import { useBoardFit } from '@/components/game/useBoardFit'
import { useBoardImpact } from '@/components/game/useBoardImpact'
import { ScorePopLayer, scorePopTone, type ScorePopTone } from '@/components/game/score-pops'
import { RevealLayer } from '@/effects'
import { ComboAura, useAuraTuning } from '@/effects/ambient'
import { gameCoinKey, useCoinReward, useWallet } from '@/game/coins'
import { BOSS_RULES, ITEM_RULES } from '@/game/config'
import { CONSUMABLES, consumeArmed, isArmed, itemInfo, revealMsFor, spendArmed } from '@/game/items'
import { HEROES } from '@/game/heroes'
import { bossBeaten, readProgress, rememberBossWin, useProgress } from '@/game/progress'
import {
  challengeBeaten,
  challengeLevel,
  challengeRules,
  readChallengeRecords,
  rememberChallengeWin,
  useChallengeRecords,
  type Challenge,
} from '@/game/challenges'
import { hintOpacityAt, rememberHint, useHints } from '@/game/initiation'
import { boardPositions, partitionPositions, readStats } from '@/game/stats'
import {
  bossComboTier,
  rateBossFight,
  useBossGame,
  windowOf,
  NO_BOSS_PERKS,
  type BossComboTier,
  type BossJudgement,
  type BossNote,
  type BossSetup,
  type BossState,
} from '@/game/boss'
import type { GuessResult } from '@/game/engine/types'
import { coinShareOf, TIERS, WORLD, type World } from '@/game/levels/levels'
import { createNeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { useKeyboardControls } from '@/game/input/useKeyboardControls'
import { stringNumber } from '@/game/music/tuning'
import { requestLandscape } from '@/lib/landscape'
import { useTouchDevice } from '@/lib/touch'
import { cn } from '@/lib/utils'
import { GAME_BACKDROP_CLASS } from '../backdrop'
import { BossHud } from './BossHud'
import { BossLayer } from './BossLayer'
import { BossOverlay } from './BossOverlay'
import { ChallengesUnlockModal, HeroUnlockModal } from './HeroUnlockModal'

/** L'écran de fin attend que le dernier jugement ait pu être lu (ms). */
const END_SCREEN_DELAY_MS = 900

/**
 * Le palier du combo s'annonce une seconde après son déclenchement : à cet
 * instant précis part une nouvelle note, annoncée elle aussi (ms).
 */
const COMBO_ANNOUNCE_DELAY_MS = 1000

const COMBO_ANNOUNCEMENT: Record<BossComboTier, string> = {
  combo: 'Combo : points doublés',
  fire: 'Combo en feu : points triplés',
}

/**
 * Temps de réaction prêté à chaque jugement pour la révélation : les effets du
 * mode classique s'emballent sur les réponses rapides (coup critique sous 0,5 s).
 */
const REVEAL_REACTION_MS: Record<BossJudgement, number | null> = {
  perfect: 400,
  great: 900,
  good: 1800,
  wrong: 1800,
  miss: null,
}

const isSuccess = (judgement: BossJudgement) =>
  judgement === 'perfect' || judgement === 'great' || judgement === 'good'

/** Note bonus manquée ou fausse : elle ne coûte rien, et passe sans révélation ni impact. */
const isSilent = (hit: NonNullable<BossState['lastHit']>, notes: readonly BossNote[]) =>
  notes[hit.index]?.bonus === true && !isSuccess(hit.judgement)

/**
 * Dernier jugement du boss, traduit en tentative du mode classique : la même
 * révélation (étiquette de la note, effet, intensité selon la série) se joue
 * sur la cible. Un raté s'y lit comme un temps écoulé, la bonne note révélée.
 */
function revealResultOf({
  lastHit: hit,
  notes,
  combo,
}: Pick<BossState, 'lastHit' | 'notes' | 'combo'>): GuessResult | null {
  if (!hit) return null
  const { id, stringIndex, fret, pc, bonus } = notes[hit.index]
  const correct = isSuccess(hit.judgement)
  return {
    id: Math.round(hit.at),
    challenge: { id, stringIndex, fret, pc },
    guess: hit.guess,
    correct,
    streak: correct ? combo : 0,
    at: hit.at,
    reactionMs: REVEAL_REACTION_MS[hit.judgement],
    basePoints: hit.points / hit.multiplier,
    // La pastille « ×2 » ou « ×3 » de la révélation suit le combo, comme en partie classique.
    multiplier: hit.multiplier,
    points: hit.points,
    comboTriggered: correct && !bonus && combo === BOSS_RULES.combo.triggerCount,
    assisted: false,
    // Butin remporté : l'annonce du mode classique le dit.
    ...(hit.loot ? { loot: hit.loot } : {}),
  }
}

export interface BossScreenProps {
  /** Monde dont on affronte le boss (palier 4 par défaut). */
  world?: World
  /**
   * Challenge : un boss hors campagne, sur sa musique, avec son terrain et sa
   * cadence ; il remplace celui du monde.
   */
  challenge?: Challenge
  /**
   * Retour à l'écran des challenges : proposé à la fin d'un challenge, et par
   * l'annonce de leur ouverture, quand tombe le boss du dernier palier.
   */
  onChallenges?: () => void
  /** Interrupteur de mode, posé en tête du HUD. */
  modeSwitch?: ReactNode
  /** Retour à l'accueil, proposé à la fin du combat. */
  onHome?: () => void
  className?: string
}

/**
 * Écran du boss final : HUD avec barre de vie, et le manche. Au clavier, il
 * reste seul, pour laisser toute la hauteur aux fantômes qui montent du bas de
 * l'écran ; sur écran tactile, un piano s'y ajoute dessous, et les fantômes,
 * partis du même bas d'écran, jaillissent de son bord. Toute la logique vit
 * dans `useBossGame`.
 */
export function BossScreen({
  world,
  challenge,
  onChallenges,
  modeSwitch,
  onHome,
  className,
}: BossScreenProps) {
  // Challenge : son terrain et ses réglages, à la vitesse de défilement choisie.
  const setup = useMemo<BossSetup | undefined>(
    () =>
      challenge && {
        level: challengeLevel(challenge),
        rulesFor: (speed: number) => challengeRules(challenge, speed),
      },
    [challenge],
  )
  const boss = useBossGame({ world, setup })
  const { state, start, press, release, suspend, resume } = boss
  const playing = state.phase === 'playing'
  const layout = useMemo(() => createNeckLayout({ tuning: boss.tuning }), [boss.tuning])
  // Sur écran tactile, sans clavier, on joue au piano.
  const touch = useTouchDevice()
  // Au piano, un cinquième de la scène reste à la piste des fantômes.
  const { mainRef, pianoRef, maxWidth } = useBoardFit(
    layout.viewBox.width / layout.viewBox.height,
    { reserveShare: touch ? 0.2 : 0 },
  )

  const [overlayFor, setOverlayFor] = useState<number | null>(null)
  useEffect(() => {
    const endedAt = state.endedAt
    if (endedAt === null) return
    const timer = window.setTimeout(
      () => setOverlayFor(endedAt),
      Math.max(0, endedAt + END_SCREEN_DELAY_MS - performance.now()),
    )
    return () => window.clearTimeout(timer)
  }, [state.endedAt])
  const overlayVisible = state.phase === 'ready' || overlayFor === state.endedAt

  // Pièces : le combat fini, son score converti et la prime de ses étoiles
  // créditent le portefeuille, une seule fois par combat.
  const ended = state.phase === 'won' || state.phase === 'lost'
  // Consommables : activés, ils servent au combat suivant (voir `startFight`).
  // Les lampes multiplient le score affiché et ses pièces, pas les étoiles ;
  // tombées en butin, elles multiplient les points des réussites suivantes.
  const { inventory } = useWallet()
  const [loadout, setLoadout] = useState({ scoreBoost: 1 })
  const { scoreBoost } = loadout
  const worldTier = (world ?? WORLD).tier
  // Héros que rallie ce boss, vaincu : celui de son palier, ou celui d'un ancien
  // palier pour un challenge qui en porte un.
  const heroTier = challenge ? (challenge.heroTier ?? null) : worldTier
  // Le boss était-il encore invaincu au départ du combat ? (relu à chaque départ)
  const isFirstWin = () =>
    challenge
      ? !challengeBeaten(readChallengeRecords(), challenge.id)
      : !bossBeaten(readProgress(), worldTier)
  const isHeroDue = () => heroTier !== null && !bossBeaten(readProgress(), heroTier)
  const [firstWin, setFirstWin] = useState(isFirstWin)
  const [heroDue, setHeroDue] = useState(isHeroDue)
  // Challenge : meilleur score au départ, pour saluer un nouveau record.
  const [bestBefore, setBestBefore] = useState(() =>
    challenge ? (readChallengeRecords()[challenge.id]?.score ?? null) : null,
  )
  const coins = useCoinReward(
    ended && state.startedAt !== null ? gameCoinKey('boss', state.startedAt) : null,
    {
      score: state.score * scoreBoost,
      stars: rateBossFight(state, boss.rules).stars,
      // Initiation : la moitié seulement ; un challenge verse tout.
      share: challenge ? 1 : coinShareOf(world ?? WORLD),
      // Déjà vaincu : son butin est remporté, une victoire ne verse plus que les pièces du score.
      claimed: state.phase === 'won' && !firstWin,
    },
  )
  // Avant le combat, le panneau de départ dit si le butin est déjà remporté.
  const progress = useProgress()
  const records = useChallengeRecords()
  const looted = challenge
    ? challengeBeaten(records, challenge.id)
    : bossBeaten(progress, worldTier)

  // Victoire : le boss vaincu rejoint les héros de l'inventaire (la meilleure note reste).
  // Première victoire : une modale façon coffre de butin annonce le nouveau héros,
  // une fois l'écran de fin affiché.
  // Challenge vaincu : son record (score de base, sans les lampes) ; s'il porte
  // un héros, celui-ci se rallie comme après le boss de son palier.
  const bossStars = state.phase === 'won' ? rateBossFight(state, boss.rules).stars : null
  const { score, bestCombo } = state
  useEffect(() => {
    if (bossStars === null || bossStars <= 0) return
    if (challenge) rememberChallengeWin(challenge.id, { stars: bossStars, score, combo: bestCombo })
    if (heroTier !== null) rememberBossWin(heroTier, bossStars)
  }, [bossStars, heroTier, challenge, score, bestCombo, state.endedAt])
  const newRecord =
    challenge !== undefined && state.phase === 'won' && state.score > (bestBefore ?? 0)
  const [unlockSeenFor, setUnlockSeenFor] = useState<number | null>(null)
  const unlockedHero =
    heroDue && bossStars !== null && overlayVisible && unlockSeenFor !== state.endedAt
      ? (HEROES.find((hero) => hero.tier === heroTier && hero.id !== 'none') ?? null)
      : null
  const closeUnlock = () => setUnlockSeenFor(state.endedAt)
  // Boss du dernier palier vaincu pour la première fois : la campagne est
  // finie, le mode Challenges s'ouvre. L'annonce suit celle du héros.
  const [challengesSeenFor, setChallengesSeenFor] = useState<number | null>(null)
  const challengesOpened =
    !challenge &&
    worldTier === TIERS &&
    firstWin &&
    bossStars !== null &&
    overlayVisible &&
    unlockedHero === null &&
    challengesSeenFor !== state.endedAt
  const closeChallenges = () => setChallengesSeenFor(state.endedAt)

  // Médiator neuf : quand il relève le joueur, un exemplaire quitte la réserve
  // (une seule fois par combat) ; une annonce le dit un instant.
  const spentFor = useRef<number | null>(null)
  useEffect(() => {
    if (!state.revived || state.startedAt === null || spentFor.current === state.startedAt) return
    spentFor.current = state.startedAt
    spendArmed('pick')
  }, [state.revived, state.startedAt])
  const revival = state.revival
  const [revivalShownFor, setRevivalShownFor] = useState<number | null>(null)
  useEffect(() => {
    if (!revival) return
    const timer = window.setTimeout(
      () => setRevivalShownFor(revival.id),
      Math.max(0, revival.at + ITEM_RULES.pick.introMs - performance.now()),
    )
    return () => window.clearTimeout(timer)
  }, [revival])
  const revivalNotice =
    playing && revival && revivalShownFor !== revival.id
      ? { id: revival.id, lifeShare: ITEM_RULES.pick.bossLifeShare }
      : null

  // Cordes neuves : déclenchées quand la vie devient basse, elles nomment chaque
  // note jusqu'à `revealUntil` (repoussé par une suspension).
  const { revealUntil } = state
  const [revealOverAt, setRevealOverAt] = useState<number | null>(null)
  useEffect(() => {
    if (revealUntil === null || state.suspendedAt !== null) return
    const timer = window.setTimeout(
      () => setRevealOverAt(revealUntil),
      Math.max(0, revealUntil - performance.now()),
    )
    return () => window.clearTimeout(timer)
  }, [revealUntil, state.suspendedAt])
  const revealing =
    playing && state.suspendedAt === null && revealUntil !== null && revealOverAt !== revealUntil
  const target = state.notes[state.cursor]
  const targetKey = target ? `${target.stringIndex}:${target.fret}` : null

  // Combat suspendu (écran en portrait, page quittée) : tout attend la reprise.
  const suspended = state.suspendedAt !== null
  const blocked = usePortraitBlocked()
  useAutoSuspend(playing && !suspended, suspend)

  // Lancer ou reprendre, d'un geste du joueur : sur écran tactile, plein écran
  // et paysage verrouillé quand l'appareil le permet.
  const startFight = () => {
    setFirstWin(isFirstWin())
    setHeroDue(isHeroDue())
    if (challenge) setBestBefore(readChallengeRecords()[challenge.id]?.score ?? null)
    void requestLandscape()
    const used = consumeArmed(['lamps', 'partition', 'strings', 'beer', 'echo'])
    // Partoche : les cases les plus fragiles du joueur, sur tout le manche du boss.
    const positions = used.includes('partition')
      ? partitionPositions(readStats(), boardPositions([boss.level]), ITEM_RULES.partition.notes)
      : undefined
    const bonusChance = used.includes('beer') ? ITEM_RULES.beer.triadChanceMultiplier : 1
    setLoadout({ scoreBoost: used.includes('lamps') ? ITEM_RULES.lamps.scoreMultiplier : 1 })
    start({
      perks: {
        ...NO_BOSS_PERKS,
        // Le médiator veille sans se consumer : il ne part que s'il sert.
        revive: isArmed(inventory, 'pick'),
        echo: used.includes('echo'),
        revealMs: revealMsFor(inventory, used.includes('strings')),
      },
      positions,
      bonusChance,
      // Butin : comme en partie classique, tout consommable qui n'agit pas déjà
      // sur le combat peut tomber, et s'applique aussitôt remporté.
      loot: {
        pool: CONSUMABLES.map((item) => item.id).filter(
          (id) => !used.includes(id) && !(id === 'pick' && isArmed(inventory, 'pick')),
        ),
        partition: partitionPositions(
          readStats(),
          boardPositions([boss.level]),
          ITEM_RULES.partition.notes,
        ),
        revealMs: revealMsFor(inventory, true),
      },
    })
  }
  const resumeFight = () => {
    void requestLandscape()
    resume()
  }

  const confirm = () => {
    if (blocked) return
    // La modale du héros débloqué se referme d'abord, puis l'annonce des challenges.
    if (unlockedHero) return closeUnlock()
    if (challengesOpened) return closeChallenges()
    if (suspended) resumeFight()
    else if (overlayVisible && !playing) startFight()
  }
  const { sharpMode, pressed } = useKeyboardControls({
    onNote: press,
    onRelease: release,
    onConfirm: confirm,
  })

  // Mêmes retours qu'en mode classique : impact du manche et révélation de la note.
  const { ref: boardRef, impact } = useBoardImpact()
  // Un impact par jugement : une reprise, qui décale les notes, n'en rejoue aucun.
  const lastHit = state.lastHit
  const { notes, combo } = state
  const impactOf = useEffectEvent((hit: NonNullable<BossState['lastHit']>) => {
    if (!isSilent(hit, notes)) impact(isSuccess(hit.judgement))
  })
  useEffect(() => {
    if (lastHit) impactOf(lastHit)
  }, [lastHit])
  // Son : un « Parfait » est un coup critique ; le combo a ses effets, comme en partie classique.
  useEffect(() => {
    if (lastHit?.judgement === 'perfect') playCritical()
  }, [lastHit])
  // Le boss tombe : la cadence de victoire.
  const won = state.phase === 'won'
  useEffect(() => {
    if (won) playVictory()
  }, [won])
  // Dernier jugement, série et notes changent ensemble : une révélation par jugement.
  // Une note bonus qui passe sans révélation laisse la précédente en place (un
  // résultat nul effacerait toutes les révélations en cours).
  const [revealed, setRevealed] = useState<{
    source: BossState['lastHit']
    result: GuessResult | null
  }>({ source: null, result: null })
  if (lastHit !== revealed.source) {
    setRevealed({
      source: lastHit,
      result:
        lastHit && isSilent(lastHit, notes)
          ? revealed.result
          : revealResultOf({ lastHit, notes, combo }),
    })
  }
  const reveal = revealed.result
  // Initiation : chaque jugement règle le nom de sa case, comme en partie classique.
  const nameHints = !challenge && world?.initiation === true
  const hintedFor = useRef<number | null>(null)
  useEffect(() => {
    if (!nameHints || !reveal || hintedFor.current === reveal.id) return
    hintedFor.current = reveal.id
    rememberHint(reveal.challenge.stringIndex, reveal.challenge.fret, reveal.correct)
  }, [nameHints, reveal])
  const hints = useHints()
  const nameHint = nameHints && playing && targetKey !== null ? hintOpacityAt(hints, targetKey) : 0
  // Nom de la note à jouer, sur sa case : en entier pendant les cordes neuves,
  // estompé selon l'initiation sinon.
  const nameOpacity = revealing ? 1 : nameHint
  // Points jaillis d'une note bonus : ambrés, comme elle a volé (sauf coup critique).
  const popToneOf = useCallback(
    (result: GuessResult): ScorePopTone => {
      const tone = scorePopTone(result)
      const bonus = notes.some((note) => note.id === result.challenge.id && note.bonus)
      return bonus && tone !== 'crit' ? 'assist' : tone
    },
    [notes],
  )
  // Le piano s'allume comme en partie classique : touche jouée, juste ou fausse,
  // et la bonne note sur une erreur ou un raté.
  const pianoFeedback = useMemo<PianoFeedback | null>(
    () =>
      reveal && {
        id: reveal.id,
        guess: reveal.guess,
        answer: reveal.challenge.pc,
        correct: reveal.correct,
      },
    [reveal],
  )

  // Challenge : sa musique, calée sur la cadence des notes.
  useFightMusic(challenge?.song ?? null, state, boss.chartRules.intervalMs)

  // Combo : l'aura bleue du mode classique, puis enflammée. Elle garde la couleur
  // de son dernier palier le temps de s'éteindre, et passe sous fantômes et révélations.
  const tier = playing ? bossComboTier(combo) : null
  useComboSounds(tier)
  const [auraTier, setAuraTier] = useState<BossComboTier>('combo')
  if (tier && tier !== auraTier) setAuraTier(tier)
  // Réglages du code, retouchés dans le lab le cas échéant.
  const auraTuning = useAuraTuning()
  const auraConfig = auraTier === 'fire' ? auraTuning.fire : auraTuning.combo

  const [comboAnnouncement, setComboAnnouncement] = useState('')
  // Suspendu, le combat n'annonce rien : le palier se dira après la reprise.
  useEffect(() => {
    if (suspended) return
    const timer = window.setTimeout(
      () => setComboAnnouncement(tier ? COMBO_ANNOUNCEMENT[tier] : ''),
      tier ? COMBO_ANNOUNCE_DELAY_MS : 0,
    )
    return () => window.clearTimeout(timer)
  }, [tier, suspended])

  const overlay = useCallback(
    (projection: BoardProjection) => (
      <>
        <ComboAura
          active={tier !== null}
          config={auraConfig}
          layout={layout}
          projection={projection}
        />
        <BossLayer
          state={state}
          layout={layout}
          projection={projection}
          floorRef={touch ? pianoRef : undefined}
        />
        {/* Cordes neuves, initiation : le nom de la note à jouer. */}
        <NoteNamesLayer
          visible={nameOpacity > 0}
          layout={layout}
          projection={projection}
          target={target ?? null}
          opacity={nameOpacity}
        />
        <RevealLayer result={reveal} layout={layout} projection={projection} />
        <ScorePopLayer
          result={reveal}
          layout={layout}
          projection={projection}
          toneOf={popToneOf}
          boost={scoreBoost}
        />
      </>
    ),
    [
      tier,
      auraConfig,
      state,
      reveal,
      layout,
      touch,
      pianoRef,
      popToneOf,
      target,
      scoreBoost,
      nameOpacity,
    ],
  )

  // Annonce de chaque note à son départ, au moment où elle paraît à l'écran (soit
  // son trajet avant de la jouer), dans l'ordre des départs : une note bonus, plus
  // rapide, part après des notes qu'elle devance à l'arrivée.
  const launchOrder = useMemo(
    () =>
      state.notes
        .map((_, index) => index)
        .sort((a, b) => state.notes[a].launchAt - state.notes[b].launchAt || a - b),
    [state.notes],
  )
  // Chaque annonce retient sa place dans la file à l'instant où elle sonne :
  // combien de notes la séparent de celle à jouer.
  // Une reprise décale la partition sans la remplacer : la file se reconnaît
  // à son combat (`startedAt`), et non aux notes elles-mêmes. La note annoncée
  // est retenue par son index, que l'ordre des départs bouge ou non.
  const [launched, setLaunched] = useState<{
    startedAt: number | null
    step: number
    index: number
    ahead: number
  } | null>(null)
  const announce = useEffectEvent((step: number) => {
    // La note à jouer : la première dont la fenêtre est encore ouverte (un raté
    // échu peut ne pas avoir encore été jugé).
    const now = performance.now()
    let current = state.cursor
    while (
      current < state.notes.length &&
      now > state.notes[current].hitAt + windowOf(state.notes[current]).lateMs
    ) {
      current++
    }
    const index = launchOrder[step]
    setLaunched({ startedAt: state.startedAt, step, index, ahead: index - current })
  })
  const launchedStep = playing && launched?.startedAt === state.startedAt ? launched.step : -1
  // Suspendu, le combat n'annonce rien : la note suivante part plus tard.
  useEffect(() => {
    if (!playing || suspended) return
    const step = launchedStep + 1
    const note = state.notes[launchOrder[step]]
    if (!note) return
    const timer = window.setTimeout(
      () => announce(step),
      Math.max(0, note.launchAt - performance.now()),
    )
    return () => window.clearTimeout(timer)
  }, [playing, suspended, state.notes, launchOrder, launchedStep])
  const announced = launchedStep >= 0 && launched ? state.notes[launched.index] : undefined
  // Une note bonus part après des notes qu'elle devance : l'annonce dit sa place.
  const bonusPlace =
    !launched || launched.ahead <= 1
      ? 'juste après la note à jouer'
      : launched.ahead === 2
        ? 'après la note suivante'
        : `dans ${launched.ahead} notes`

  return (
    <div
      data-slot="boss-screen"
      className={cn(GAME_BACKDROP_CLASS, 'flex h-dvh flex-col overflow-hidden', className)}
    >
      <BossHud
        state={state}
        bossLife={boss.rules.bossLife}
        title={challenge?.name}
        leading={modeSwitch}
        scoreBoost={scoreBoost}
        partition={playing && state.perks.partition.length > 0}
        bonusChance={playing ? state.perks.bonusChance : 1}
        className="shrink-0"
      />
      <main
        ref={mainRef}
        data-slot="game-stage"
        data-touch={touch || undefined}
        className={cn(
          'relative flex min-h-0 flex-1 flex-col items-center px-4 pt-2 pb-[clamp(0.75rem,3vh,1.5rem)]',
          // Au piano, le manche monte et le piano descend : entre eux, la piste des fantômes.
          touch ? 'justify-between gap-4 pt-[clamp(1.25rem,6vh,2.5rem)]' : 'justify-center',
        )}
      >
        <div
          ref={boardRef}
          data-slot="game-board"
          data-combo={tier ?? undefined}
          className="relative w-full"
          style={{ maxWidth }}
        >
          <Fretboard layout={layout} marker={null} overlay={overlay} />
        </div>
        {touch && (
          // Hors combat, le piano sort du parcours clavier et de l'arbre d'accessibilité.
          <div
            ref={pianoRef}
            data-slot="game-piano"
            className="w-full"
            inert={!playing || suspended}
          >
            <Piano
              onPress={press}
              onRelease={release}
              pressed={pressed}
              sharpMode={sharpMode}
              feedback={pianoFeedback}
              disabled={!playing || suspended}
              // Plus bas qu'en partie classique : la piste des fantômes y gagne.
              className="[&_[data-slot=piano-keybed]]:[--keybed-h:clamp(4.5rem,min(max(6rem,26cqw),22dvh),9rem)]"
            />
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {announced
            ? `${announced.bonus ? (announced.onBeat ? 'Note bonus' : `Note bonus, ${bonusPlace}`) : 'Ensuite'} : corde ${stringNumber(boss.tuning, announced.stringIndex)}, case ${announced.fret}` +
              (announced.loot ? `, elle porte : ${itemInfo(announced.loot).name}` : '')
            : ''}
        </p>
        <p className="sr-only" aria-live="polite">
          {comboAnnouncement}
        </p>
        {/* Butin remporté : l'annonce du mode classique, au-dessus du manche. */}
        <div
          data-slot="stage-banners"
          className="pointer-events-none absolute top-2 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5 short:top-0.5 short:gap-1"
        >
          <LootBanner result={playing ? reveal : null} boss />
        </div>
        <ReviveIntro revival={revivalNotice} />
        <BossOverlay
          state={state}
          visible={overlayVisible}
          coins={coins}
          looted={looted}
          touch={touch}
          scoreBoost={scoreBoost}
          rules={boss.chartRules}
          challenge={challenge}
          newRecord={newRecord}
          onStart={startFight}
          onHome={onHome}
          onChallenges={challenge ? onChallenges : undefined}
        />
        <PauseOverlay open={suspended} onResume={resumeFight} />
        <HeroUnlockModal hero={unlockedHero} onClose={closeUnlock} />
        <ChallengesUnlockModal
          open={challengesOpened}
          onClose={closeChallenges}
          onOpen={
            onChallenges &&
            (() => {
              closeChallenges()
              onChallenges()
            })
          }
        />
      </main>
    </div>
  )
}
