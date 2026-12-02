import { ASSIST_RULES, GAME_FEEL, ITEM_RULES, TRIAD_RULES } from '@/game/config'
import {
  createAssistChallenge,
  createChallenge,
  createOctaveChallenge,
  tunerCanRetry,
  type Random,
} from '@/game/engine/challenge'
import { createInitialState, gameReducer } from '@/game/engine/reducer'
import { drawLevel } from '@/game/engine/modifiers'
import { deadlineAt, noteDeadlineAt, scaleNoteDeadlineAt } from '@/game/engine/selectors'
import {
  canStartTriad,
  createTriadVoicing,
  planTriad,
  scaleChallenge,
  triadChallenge,
} from '@/game/engine/triad'
import type { AssistState, Challenge, GameState, Perks } from '@/game/engine/types'
import type { LevelConfig } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { STANDARD_TUNING } from '@/game/music/tuning'

/**
 * Joueur simulé : son temps de réaction suit une loi log-normale (médiane,
 * dispersion) et chaque réponse est juste avec la probabilité `accuracy`.
 */
export interface PlayerProfile {
  name: string
  /** Temps de réaction médian (ms) sur une note ordinaire. */
  medianMs: number
  /** Dispersion (écart type du logarithme) des temps de réaction. */
  sigma: number
  /** Part de réponses justes. */
  accuracy: number
}

/**
 * Profils de référence pour l'équilibrage, calés sur l'expérience du jeu : un
 * joueur « très fort » marque environ 60 000 points sur tout le manche en 2 minutes, soit 6 000
 * pièces de plus avec un score doublé.
 */
export const PLAYER_PROFILES = {
  average: { name: 'moyen', medianMs: 1200, sigma: 0.4, accuracy: 0.92 },
  good: { name: 'bon', medianMs: 800, sigma: 0.35, accuracy: 0.96 },
  expert: { name: 'très fort', medianMs: 500, sigma: 0.3, accuracy: 0.99 },
} as const satisfies Record<string, PlayerProfile>

/** Les notes du parcours de gamme s'affichent d'avance : on les trouve un peu plus vite. */
const SCALE_NOTE_SPEEDUP = 0.85

/** Générateur pseudo-aléatoire reproductible (mulberry32). */
export function seededRandom(seed: number): Random {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Joue une partie classique complète, sans interface, sur une horloge
 * virtuelle : le réducteur du jeu, orchestré comme le fait `useGame` (pauses
 * après chaque réponse, triades annoncées puis ouvertes, parcours de gamme,
 * coup de pouce, épuisement du combo, fin du temps). Rend l'état final.
 * Même `seed`, même partie.
 */
export function simulateClassicGame(
  profile: PlayerProfile,
  seed: number,
  levelIndex = 0,
  /** Variante du niveau à essayer (équilibrage), à la place de celui de `levelIndex`. */
  variant?: LevelConfig,
  /** Bonus du joueur (objets) pour la partie ; aucun par défaut. */
  perks?: Perks,
): GameState {
  const random = seededRandom(seed)
  const player = seededRandom(seed * 7919 + 1)
  const gauss = () =>
    Math.sqrt(-2 * Math.log(Math.max(1e-9, player()))) * Math.cos(2 * Math.PI * player())
  const tuning = STANDARD_TUNING
  let id = 0
  let t = 0
  let state = createInitialState(levelIndex)
  const dispatch = (action: Parameters<typeof gameReducer>[1]) => {
    state = gameReducer(state, action)
  }
  const makeChallenge = (previous: Challenge | null, assist: AssistState | null) =>
    assist
      ? createAssistChallenge(
          ++id,
          state.level,
          tuning,
          random,
          assist.pc,
          previous,
          ASSIST_RULES.samePosition,
        )
      : createChallenge(++id, drawLevel(state, t), tuning, random, previous)

  /** Après une réponse révélée : note suivante, imposée ou tirée, ou annonce d'une triade. */
  const advance = () => {
    const last = state.lastResult!
    if (state.scaleRun) {
      dispatch({
        type: 'next',
        challenge: scaleChallenge(++id, state.scaleRun, state.scaleRun.step),
        now: t,
      })
      return
    }
    if (state.triad) {
      dispatch({
        type: 'next',
        challenge: triadChallenge(++id, state.triad, state.triad.step),
        now: t,
      })
      return
    }
    // Tuner : la note ratée revient à l'octave, comme dans `useGame`.
    const octave =
      state.perks.tuner && tunerCanRetry(last, state.assist) && random() < ITEM_RULES.tuner.chance
        ? createOctaveChallenge(id + 1, state.level, tuning, random, last.challenge)
        : null
    if (octave) {
      id++
      dispatch({ type: 'next', challenge: octave, now: t })
      return
    }
    const voicing =
      canStartTriad(state) && random() < TRIAD_RULES.chance * state.perks.triadChance
        ? createTriadVoicing(state.level, tuning, random, last.challenge)
        : null
    if (voicing) {
      dispatch({ type: 'announceTriad', now: t, triad: planTriad(voicing, state.level, tuning) })
      return
    }
    dispatch({ type: 'next', challenge: makeChallenge(last.challenge, state.assist), now: t })
  }

  dispatch({ type: 'start', now: t, challenge: makeChallenge(null, null), perks })
  if (variant) state = { ...state, level: variant }
  // Réponse prévue à la note en cours : quand, et juste ou non (tirée une fois par note).
  let answer = null as { id: number; at: number; correct: boolean } | null
  let lastResult = state.lastResult
  let revealedAt = t
  for (let guard = 0; state.phase === 'playing' && guard < 10_000; guard++) {
    if (state.lastResult !== lastResult) {
      lastResult = state.lastResult
      revealedAt = t
    }
    const challenge = state.challenge
    if (!state.locked && challenge && answer?.id !== challenge.id) {
      const median = profile.medianMs * (challenge.scale ? SCALE_NOTE_SPEEDUP : 1)
      answer = {
        id: challenge.id,
        at: t + median * Math.exp(profile.sigma * gauss()),
        correct: player() < profile.accuracy,
      }
    }

    // Prochain événement : le premier à échoir, comme les minuteurs de `useGame`.
    const events: Array<[at: number, run: () => void]> = []
    const deadline = deadlineAt(state)
    if (deadline !== null)
      events.push([deadline, () => dispatch({ type: 'timeUp', now: deadline })])
    const scaleDeadline = scaleNoteDeadlineAt(state)
    if (scaleDeadline !== null) {
      events.push([scaleDeadline, () => dispatch({ type: 'scaleNoteTimeUp', now: scaleDeadline })])
    }
    // Anneau, métronome : la note ordinaire sans réponse à temps est manquée.
    const noteDeadline = noteDeadlineAt(state)
    if (noteDeadline !== null) {
      events.push([noteDeadline, () => dispatch({ type: 'noteTimeUp', now: noteDeadline })])
    }
    const comboEndsAt = state.combo?.endsAt ?? null
    if (comboEndsAt !== null && state.pausedAt === null) {
      events.push([comboEndsAt, () => dispatch({ type: 'comboExpire', now: comboEndsAt })])
    }
    if (!state.locked && challenge && answer) {
      const { at, correct } = answer
      const pc = (correct ? challenge.pc : (challenge.pc + 1) % 12) as PitchClass
      events.push([at, () => dispatch({ type: 'guess', pc, now: at, roll: random() })])
    }
    if (state.locked && state.lastResult) {
      const intro = state.triadIntro
      if (intro) {
        const { at, id: _id, ...plan } = intro
        events.push([
          at + TRIAD_RULES.introMs,
          () =>
            dispatch({
              type: 'next',
              challenge: triadChallenge(++id, plan, 0),
              now: t,
              triad: plan,
            }),
        ])
      } else {
        // Au métronome, la note suivante tombe sur la mesure suivante.
        const metronome = state.level.modifiers?.metronome
        const last = state.lastResult.challenge
        const shownAt = state.challengeShownAt
        const nextAt =
          metronome && !last.triad && !last.scale && shownAt !== null
            ? Math.max(revealedAt, shownAt + metronome.intervalMs)
            : revealedAt +
              (state.lastResult.correct ? GAME_FEEL.holdAfterCorrectMs : GAME_FEEL.holdAfterWrongMs)
        events.push([nextAt, advance])
      }
    }
    if (events.length === 0) break
    const [at, run] = events.reduce((first, event) => (event[0] < first[0] ? event : first))
    t = Math.max(t, at)
    run()
  }
  return state
}
