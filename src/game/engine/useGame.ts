import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'

import { ASSIST_RULES, GAME_FEEL, ITEM_RULES, TRIAD_RULES } from '@/game/config'
import type { PitchClass } from '@/game/music/notes'
import { STANDARD_TUNING, type Tuning } from '@/game/music/tuning'
import {
  createAssistChallenge,
  createChallenge,
  createChallengeAmong,
  createOctaveChallenge,
  tunerCanRetry,
  type Random,
} from './challenge'
import {
  createGameEventBus,
  diffGameEvents,
  emitGameEvent,
  EMPTY_EVENT_SNAPSHOT,
  type GameEventBus,
  type GameEventSnapshot,
} from './events'
import { createInitialState, gameReducer } from './reducer'
import { drawLevel } from './modifiers'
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
  const [state, dispatch] = useReducer(gameReducer, options.initialLevel ?? 0, createInitialState)
  const events = useMemo(() => createGameEventBus(), [])

  // Identifiants uniques sur toute la session : deux révélations ne partagent jamais une clé.
  const nextId = useRef(0)
  // Avec une partition (ou sur un niveau qui vise les cases fragiles), les
  // notes ordinaires sont tirées parmi ses cases ; en révision, dans la
  // section de cases en cours.
  const { partition, focus } = state.perks
  const { level, startedAt, pausedMs, pausedAt } = state
  const makeChallenge = useCallback(
    (
      previous: Challenge | null,
      assist: AssistState | null = null,
      positions: readonly FretPosition[] = partition.length > 0 ? partition : focus,
    ) =>
      assist
        ? createAssistChallenge(
            ++nextId.current,
            level,
            tuning,
            random,
            assist.pc,
            previous,
            ASSIST_RULES.samePosition,
          )
        : positions.length > 0
          ? createChallengeAmong(++nextId.current, positions, tuning, random, previous)
          : createChallenge(
              ++nextId.current,
              drawLevel({ level, startedAt, pausedMs, pausedAt }, now()),
              tuning,
              random,
              previous,
            ),
    [level, startedAt, pausedMs, pausedAt, tuning, random, partition, focus],
  )

  const start = useCallback(
    (perks: Perks = NO_PERKS) => {
      if (startCountdownMs() > 0) dispatch({ type: 'prepare', now: now(), perks })
      else
        dispatch({
          type: 'start',
          now: now(),
          challenge: makeChallenge(
            null,
            null,
            perks.partition.length > 0 ? perks.partition : perks.focus,
          ),
          perks,
        })
    },
    [makeChallenge],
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
  const { scaleRun, triadCooldown, triadIntro, challengeShownAt, revival } = state
  // Bière : la triade surgit plus souvent.
  const { triadChance, tuner } = state.perks
  const suspended = state.suspendedAt !== null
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
    // Au métronome, la note suivante tombe sur la mesure suivante, quelle que
    // soit l'heure de la réponse ; sinon, après la révélation.
    const metronome = level.modifiers?.metronome
    const ordinary = !lastResult.challenge.triad && !lastResult.challenge.scale
    const hold =
      metronome && ordinary && challengeShownAt !== null
        ? Math.max(0, challengeShownAt + metronome.intervalMs - now())
        : lastResult.correct
          ? GAME_FEEL.holdAfterCorrectMs
          : GAME_FEEL.holdAfterWrongMs
    const timer = window.setTimeout(() => {
      let next: Challenge
      let opening: TriadPlan | undefined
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
        })
        const voicing =
          eligible && random() < TRIAD_RULES.chance * triadChance
            ? createTriadVoicing(level, tuning, random, lastResult.challenge)
            : null
        if (voicing && TRIAD_RULES.introMs > 0) {
          // La triade s'annonce d'abord ; l'annonce terminée, elle s'ouvrira.
          dispatch({ type: 'announceTriad', now: now(), triad: planTriad(voicing, level, tuning) })
          return
        }
        if (voicing) {
          next = triadChallenge(++nextId.current, voicing, 0)
          opening = planTriad(voicing, level, tuning)
        } else {
          next = makeChallenge(lastResult.challenge, assist)
        }
      }
      dispatch({
        type: 'next',
        challenge: next,
        now: now(),
        ...(opening ? { triad: opening } : {}),
      })
    }, hold)
    return () => window.clearTimeout(timer)
  }, [
    phase,
    locked,
    lastResult,
    suspended,
    assist,
    triad,
    scaleRun,
    triadIntro,
    revival,
    triadChance,
    tuner,
    triadsStarted,
    triadCooldown,
    correctCount,
    level,
    tuning,
    random,
    makeChallenge,
    challengeShownAt,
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

  // Anneau ou métronome : le délai de la note ordinaire s'écoule, elle est manquée.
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
