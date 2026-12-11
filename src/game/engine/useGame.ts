import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'

import {
  ASSIST_RULES,
  GAME_FEEL,
  HERO_RULES,
  ITEM_RULES,
  MODIFIER_RULES,
  SCALE_RULES,
  TRIAD_RULES,
} from '@/game/config'
import type { LevelConfig } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import {
  createHarmony,
  nextHarmonicPosition,
  triadOfChord,
  type HarmonyState,
  type PositionPool,
} from '@/game/music/harmony'
import { scaleKindsFor } from '@/game/music/scales'
import { pitchClassAt } from '@/game/music/tuning'
import { STANDARD_TUNING, type Tuning } from '@/game/music/tuning'
import { toPitchClass } from '@/game/music/notes'
import { TRIAD_INTERVALS } from '@/game/music/chords'
import {
  createAssistChallenge,
  createOctaveChallenge,
  pick,
  tunerCanRetry,
  type Random,
} from './challenge'
import { createCluster, createPair, heroDraws, heroHints, heroPool, levelPositions } from './hero'
import {
  createGameEventBus,
  diffGameEvents,
  emitGameEvent,
  EMPTY_EVENT_SNAPSHOT,
  type GameEventBus,
  type GameEventSnapshot,
} from './events'
import { lootCandidates, lootSpawned, planLoot, rollLoot } from './loot'
import { dangerAt } from './danger'
import { createInitialState, gameReducer } from './reducer'
import { drawLevel, livesLeft, maxLives } from './modifiers'
import {
  deadlineAt,
  noteDeadlineAt,
  playStartsAt,
  scaleNoteDeadlineAt,
  startCountdownMs,
} from './selectors'
import {
  canStartTriad,
  createTriadVoicing,
  planTriad,
  scaleChallenge,
  triadChallenge,
} from './triad'
import {
  NO_PERKS,
  type AssistState,
  type Challenge,
  type FretPosition,
  type GameState,
  type Perks,
  type TriadPlan,
} from './types'

export interface UseGameOptions {
  tuning?: Tuning
  random?: Random
  initialLevel?: number
  /**
   * Niveau hors du monde (l'arcade), joué à la place de celui d'`initialLevel` ;
   * lu au montage seulement.
   */
  level?: LevelConfig
}

export interface GameController {
  state: GameState
  tuning: Tuning
  /**
   * Bus d'événements ; pour un même changement d'état :
   * `guess` → `combo` → `assist` → `triad` → `triadResult` → `scaleRun` → `scaleResult`
   * → `phase` → `challenge`.
   * Une partie s'ouvre sur `phase: starting` (décompte 3, 2, 1), puis `phase: playing` et la première note.
   */
  events: GameEventBus
  /**
   * Démarre (ou redémarre) le niveau courant, après le décompte 3, 2, 1, avec
   * les bonus du joueur (`perks`, aucun par défaut).
   */
  start(perks?: Perks): void
  /** Propose une réponse ; ignorée hors partie ou pendant une révélation. */
  guess(pc: PitchClass): void
  /** Suspend la partie en cours (décompte compris) ; sans effet hors partie. */
  suspend(): void
  /** Reprend une partie suspendue, là où elle s'était arrêtée. */
  resume(): void
}

const now = () => performance.now()

export function useGame(options: UseGameOptions = {}): GameController {
  const tuning = options.tuning ?? STANDARD_TUNING
  const random = options.random ?? Math.random
  const [state, dispatch] = useReducer(gameReducer, options, ({ initialLevel = 0, level }) =>
    createInitialState(initialLevel, level),
  )
  const events = useMemo(() => createGameEventBus(), [])

  // Identifiants uniques sur toute la session : deux révélations ne partagent jamais une clé.
  const nextId = useRef(0)
  // Fil harmonique de la partie en cours (voir `@/game/music/harmony`).
  const harmony = useRef<HarmonyState | null>(null)
  // Avec une partition (ou sur un niveau qui vise les cases fragiles), les
  // notes ordinaires sont tirées parmi ses cases ; en révision, dans la
  // section de cases en cours.
  // Un héros peut, lui aussi, changer le tirage (cases fragiles).
  const {
    level,
    startedAt,
    pausedMs,
    pausedAt,
    correctCount: drawnCount,
    perks: currentPerks,
  } = state
  const makeChallenge = useCallback(
    (
      previous: Challenge | null,
      assist: AssistState | null = null,
      perks: Perks = currentPerks,
    ) => {
      if (assist) {
        return createAssistChallenge(
          ++nextId.current,
          level,
          tuning,
          random,
          assist.pc,
          previous,
          ASSIST_RULES.samePosition,
        )
      }
      const drawn = drawLevel(
        { level, startedAt, pausedMs, pausedAt, correctCount: drawnCount },
        now(),
      )
      // Les cases permises : celles du héros (pondérées), de la partition, ou du niveau.
      let pool: PositionPool
      if (heroDraws(perks)) {
        pool = heroPool(drawn, tuning, perks)
      } else {
        const positions: readonly FretPosition[] =
          perks.partition.length > 0 ? perks.partition : perks.focus
        pool = { positions: positions.length > 0 ? positions : levelPositions(drawn, tuning) }
      }
      // Fil harmonique : une grille d'accords qui module, neuve à chaque partie.
      if (previous === null || harmony.current === null) harmony.current = createHarmony(random)
      const picked = nextHarmonicPosition(harmony.current, pool, tuning, random, previous)
      harmony.current = picked.state
      events.emit('chord', { root: picked.chord.root, tones: picked.chord.tones })
      return { id: ++nextId.current, ...picked.position, pc: picked.pc }
    },
    [level, startedAt, pausedMs, pausedAt, drawnCount, tuning, random, currentPerks, events],
  )

  // Nail Butcher : la triade ouvrira un mode tiré au sort ; sinon, la règle du niveau.
  const plan = useCallback(
    (voicing: NonNullable<ReturnType<typeof createTriadVoicing>>, perks: Perks) =>
      planTriad(
        voicing,
        level,
        tuning,
        perks.hero === 'nail-butcher' ? pick(scaleKindsFor(voicing.quality), random) : undefined,
      ),
    [level, tuning, random],
  )

  // Butin : réparti au départ de chaque partie (voir `planLoot`).
  const lootPlan = useRef<readonly number[]>([])

  const start = useCallback(
    (perks: Perks = NO_PERKS) => {
      lootPlan.current = planLoot(level, random)
      if (startCountdownMs() > 0) dispatch({ type: 'prepare', now: now(), perks })
      else
        dispatch({
          type: 'start',
          now: now(),
          challenge: makeChallenge(null, null, perks),
          perks,
        })
    },
    [makeChallenge, level, random],
  )

  const guess = useCallback(
    (pc: PitchClass) => dispatch({ type: 'guess', pc, now: now(), roll: random() }),
    [random],
  )

  const suspend = useCallback(() => dispatch({ type: 'suspend', now: now() }), [])
  const resume = useCallback(() => dispatch({ type: 'resume', now: now() }), [])

  // Fin du décompte : la partie démarre sur la première note, et le temps se met à courir.
  const playAt = playStartsAt(state)
  useEffect(() => {
    if (playAt === null) return
    const timer = window.setTimeout(
      () => dispatch({ type: 'start', now: now(), challenge: makeChallenge(null) }),
      Math.max(0, playAt - now()),
    )
    return () => window.clearTimeout(timer)
  }, [playAt, makeChallenge])

  // Après une tentative : on laisse vivre la révélation, puis nouvelle note —
  // imposée par la triade ou le coup de pouce en cours, ou début d'une triade.
  // Suspendue, la partie n'attend rien : la révélation reprendra à son début.
  const { phase, locked, lastResult, challenge, assist, triad, triadsStarted, correctCount } = state
  const { scaleRun, scaleReward, triadCooldown, triadIntro, revival, queue, results } = state
  const { revived } = state
  // Bière : la triade surgit plus souvent.
  const { triadChance, tuner } = state.perks
  const suspended = state.suspendedAt !== null
  // Partie à vies dont une vie manque : une note ordinaire peut porter un cœur.
  const missingLife = (livesLeft(state) ?? 0) < (maxLives(state) ?? 0)
  useEffect(() => {
    if (phase !== 'playing' || !locked || !lastResult || suspended) return
    if (revival) {
      // Médiator neuf : l'annonce passée, la partie reprend sur une note ordinaire.
      const timer = window.setTimeout(
        () =>
          dispatch({ type: 'next', challenge: makeChallenge(lastResult.challenge), now: now() }),
        Math.max(0, revival.at + ITEM_RULES.pick.introMs - now()),
      )
      return () => window.clearTimeout(timer)
    }
    if (triadIntro) {
      // Annonce en cours : la triade s'ouvre sur sa fondamentale à son terme.
      const { at, id: _id, ...plan } = triadIntro
      const timer = window.setTimeout(
        () =>
          dispatch({
            type: 'next',
            challenge: triadChallenge(++nextId.current, plan, 0),
            now: now(),
            triad: plan,
          }),
        Math.max(0, at + TRIAD_RULES.introMs - now()),
      )
      return () => window.clearTimeout(timer)
    }
    // Parcours sans faute : la note suivante attend la fin de l'annonce du supplément.
    const hold = scaleReward
      ? Math.max(0, scaleReward.at + SCALE_RULES.rewardMs - now())
      : lastResult.correct
        ? GAME_FEEL.holdAfterCorrectMs
        : GAME_FEEL.holdAfterWrongMs
    const timer = window.setTimeout(() => {
      let next: Challenge
      let opening: TriadPlan | undefined
      let nextQueue: readonly FretPosition[] | undefined
      // Tuner : une note ordinaire ratée peut revenir aussitôt, à l'octave.
      const octave =
        tuner && tunerCanRetry(lastResult, assist) && random() < ITEM_RULES.tuner.chance
          ? createOctaveChallenge(nextId.current + 1, level, tuning, random, lastResult.challenge)
          : null
      if (octave) ++nextId.current
      if (scaleRun) {
        next = scaleChallenge(++nextId.current, scaleRun, scaleRun.step)
      } else if (triad) {
        next = triadChallenge(++nextId.current, triad, triad.step)
      } else if (octave) {
        next = octave
      } else if (queue.length > 0 && !assist) {
        // Grappe en cours (Flesh Sacrificer) : la note suivante attendait déjà, visible.
        const [head, ...rest] = queue
        next = {
          id: ++nextId.current,
          ...head,
          pc: pitchClassAt(tuning, head.stringIndex, head.fret),
        }
        nextQueue = rest
      } else {
        const eligible = canStartTriad({
          phase,
          triad,
          assist,
          triadsStarted,
          triadCooldown,
          correctCount,
          level,
          scaleRun,
          queue,
        })
        const voicing =
          eligible && random() < TRIAD_RULES.chance * triadChance
            ? createTriadVoicing(
                level,
                tuning,
                random,
                lastResult.challenge,
                harmony.current ? triadOfChord(harmony.current.chord) : null,
              )
            : null
        // La nappe passe sur l'accord de la triade, que le parcours de gamme prolonge.
        if (voicing) {
          const tones = TRIAD_INTERVALS[voicing.quality].map((i) => toPitchClass(voicing.root + i))
          events.emit('chord', { root: voicing.root, tones })
        }
        if (voicing && TRIAD_RULES.introMs > 0) {
          // La triade s'annonce d'abord ; l'annonce terminée, elle s'ouvrira.
          dispatch({ type: 'announceTriad', now: now(), triad: plan(voicing, currentPerks) })
          return
        }
        if (voicing) {
          next = triadChallenge(++nextId.current, voicing, 0)
          opening = plan(voicing, currentPerks)
        } else {
          next = makeChallenge(lastResult.challenge, assist)
          // Partie à vies : un petit cœur gravite autour de la note, qui rend une vie.
          if (missingLife && !assist && random() < MODIFIER_RULES.heartChance) {
            next = { ...next, heart: true }
          }
          // Butin : faute de cœur, la note porte le consommable suivant du plan, s'il est dû.
          const loot =
            !next.heart && !assist
              ? rollLoot(
                  lootPlan.current,
                  lootSpawned(results),
                  correctCount,
                  lootCandidates(currentPerks, revived),
                  random,
                )
              : null
          if (loot) next = { ...next, loot }
          // Flesh Sacrificer : la note peut ouvrir une grappe, ses suivantes visibles d'avance.
          const rules = HERO_RULES.fleshSacrificer
          if (
            currentPerks.hero === 'flesh-sacrificer' &&
            !assist &&
            level.targetCount - correctCount >= rules.size &&
            random() < rules.chance
          ) {
            const drawn = drawLevel({ level, startedAt, pausedMs, pausedAt, correctCount }, now())
            const positions = heroPool(drawn, tuning, currentPerks).positions
            const cluster = createCluster(next, positions, tuning, random)
            if (cluster.length > 0) nextQueue = cluster
          }
          // Aura Crusher : la note peut devenir double, sa voisine à jouer en même temps.
          if (
            currentPerks.hero === 'aura-crusher' &&
            !assist &&
            !next.heart &&
            !next.loot &&
            random() < HERO_RULES.auraCrusher.chance
          ) {
            const drawn = drawLevel({ level, startedAt, pausedMs, pausedAt, correctCount }, now())
            const pair = createPair(next, levelPositions(drawn, tuning), tuning, random)
            if (pair) next = { ...next, pair }
          }
        }
      }
      // Hope Smasher : une case fragile peut apparaître révélée.
      if (currentPerks.hero === 'hope-smasher' && heroHints(currentPerks, next, random())) {
        next = { ...next, hint: true }
      }
      dispatch({
        type: 'next',
        challenge: next,
        now: now(),
        ...(opening ? { triad: opening } : {}),
        ...(nextQueue ? { queue: nextQueue } : {}),
      })
    }, hold)
    return () => window.clearTimeout(timer)
  }, [
    events,
    phase,
    locked,
    lastResult,
    suspended,
    assist,
    triad,
    scaleRun,
    scaleReward,
    triadIntro,
    revival,
    triadChance,
    tuner,
    missingLife,
    queue,
    results,
    revived,
    currentPerks,
    plan,
    startedAt,
    pausedMs,
    pausedAt,
    triadsStarted,
    triadCooldown,
    correctCount,
    level,
    tuning,
    random,
    makeChallenge,
  ])

  // Expiration du temps imparti (reprogrammée quand du temps est accordé).
  const deadline = deadlineAt(state)
  useEffect(() => {
    if (phase !== 'playing' || deadline === null) return
    const timer = window.setTimeout(
      () => dispatch({ type: 'timeUp', now: deadline }),
      Math.max(0, deadline - now()),
    )
    return () => window.clearTimeout(timer)
  }, [phase, deadline])

  // Anneau : le délai de la note ordinaire s'écoule, elle est manquée.
  const noteDeadline = noteDeadlineAt(state)
  useEffect(() => {
    if (noteDeadline === null) return
    const timer = window.setTimeout(
      () => dispatch({ type: 'noteTimeUp', now: Math.max(now(), noteDeadline) }),
      Math.max(0, noteDeadline - now()),
    )
    return () => window.clearTimeout(timer)
  }, [noteDeadline])

  // Parcours de gamme : l'anneau de la note en attente se vide, elle est manquée.
  const scaleDeadline = scaleNoteDeadlineAt(state)
  useEffect(() => {
    if (scaleDeadline === null) return
    const timer = window.setTimeout(
      () => dispatch({ type: 'scaleNoteTimeUp', now: Math.max(now(), scaleDeadline) }),
      Math.max(0, scaleDeadline - now()),
    )
    return () => window.clearTimeout(timer)
  }, [scaleDeadline])

  // Cordes neuves armées : elles se déclenchent quand la partie entre en danger
  // (le liseré rouge s'allume), aussitôt si elle y est déjà. L'instant transmis
  // ne précède jamais l'échéance, que le réducteur vérifie.
  const revealDue = state.perks.revealMs > 0 && state.revealFromMs === null ? dangerAt(state) : null
  useEffect(() => {
    if (revealDue === null) return
    const timer = window.setTimeout(
      () => dispatch({ type: 'revealStrings', now: Math.max(now(), revealDue) }),
      Math.max(0, revealDue - now()),
    )
    return () => window.clearTimeout(timer)
  }, [revealDue])

  // Épuisement du combo. Le minuteur peut sonner une poignée de ms trop tôt :
  // l'instant transmis ne précède jamais l'échéance, sans quoi le combo resterait allumé.
  // En pause (annonce de triade, parcours de gamme) ou suspendue, la jauge est figée : rien à guetter.
  const comboEndsAt = state.combo?.endsAt ?? null
  const paused = state.pausedAt !== null || suspended
  useEffect(() => {
    if (phase !== 'playing' || comboEndsAt === null || paused) return
    const timer = window.setTimeout(
      () => dispatch({ type: 'comboExpire', now: Math.max(now(), comboEndsAt) }),
      Math.max(0, comboEndsAt - now()),
    )
    return () => window.clearTimeout(timer)
  }, [phase, comboEndsAt, paused])

  // Diffusion des événements, dans un ordre défini (voir `diffGameEvents`).
  // Le ref mémorise ce qui a déjà été publié : rien n'est émis deux fois,
  // même quand StrictMode rejoue les effets au montage.
  const emitted = useRef<GameEventSnapshot>(EMPTY_EVENT_SNAPSHOT)
  const { combo, lastTriad, lastScaleRun } = state
  useEffect(() => {
    const snapshot: GameEventSnapshot = {
      suspended,
      phase,
      challenge,
      lastResult,
      combo,
      assist,
      triadIntro,
      triad,
      lastTriad,
      scaleRun,
      lastScaleRun,
    }
    const pending = diffGameEvents(emitted.current, snapshot)
    emitted.current = snapshot
    for (const event of pending) emitGameEvent(events, event)
  }, [
    phase,
    challenge,
    lastResult,
    combo,
    assist,
    triadIntro,
    triad,
    lastTriad,
    scaleRun,
    lastScaleRun,
    suspended,
    events,
  ])

  return {
    state,
    tuning,
    events,
    start,
    guess,
    suspend,
    resume,
  }
}
