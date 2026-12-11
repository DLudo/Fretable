import { describe, expect, it } from 'vitest'

import {
  ARCADE_LEVEL_ID,
  ARCADE_LEVEL_INDEX,
  arcadeLevel,
  arcadePace,
  arcadeSetup,
} from '@/game/arcade'
import { ARCADE_RULES, GAME_FEEL } from '@/game/config'
import { rateGame } from '@/game/engine/rating'
import { createInitialState, gameReducer } from '@/game/engine/reducer'
import {
  INITIATION,
  maxAverageReactionMs,
  notesForPace,
  paceRating,
  WORLD,
} from '@/game/levels/levels'
import { PLAYER_PROFILES, simulateClassicGame } from '@/game/sim/simulate'
import {
  answerOf,
  EMPTY_STATS,
  reactionAverage,
  recordAnswer,
  type Answer,
  type FretboardStats,
} from '@/game/stats'

const answer = (correct: boolean, reactionMs: number | null): Answer => ({
  stringIndex: 2,
  fret: 5,
  correct,
  reactionMs,
})
/** Une partie retenue par l'écran Statistiques, faite de ces réponses. */
const statsOf = (answers: readonly Answer[], stats: FretboardStats = EMPTY_STATS, id = 'partie') =>
  answers.reduce((current, a) => recordAnswer(current, id, a), stats)
const times = (n: number, a: Answer) => Array.from({ length: n }, () => a)

describe('arcade : temps de réaction moyen', () => {
  it('moyenne les seules bonnes réponses chronométrées, comme l’écran Statistiques', () => {
    const stats = statsOf([
      answer(true, 1000),
      answer(true, 3000),
      answer(false, 400),
      answer(false, null),
      answer(true, null),
    ])
    expect(reactionAverage(stats)).toEqual({ averageMs: 2000, samples: 2 })
    expect(reactionAverage(EMPTY_STATS)).toEqual({ averageMs: null, samples: 0 })
  })

  it('porte sur toutes les parties retenues', () => {
    const first = statsOf(times(3, answer(true, 1000)), EMPTY_STATS, 'a')
    const both = statsOf(times(3, answer(true, 2000)), first, 'b')
    expect(reactionAverage(both)).toEqual({ averageMs: 1500, samples: 6 })
  })
})

describe('arcade : allure de la partie', () => {
  it('se cale sur la moyenne du joueur, marge comprise, arrondie à 10 ms', () => {
    const stats = statsOf([...times(4, answer(true, 2000)), answer(true, 2023)])
    expect(arcadePace(stats, 4650)).toEqual({
      reactionMs: Math.round((2004.6 * (1 + ARCADE_RULES.margin)) / 10) * 10,
      source: 'average',
      averageMs: 2004.6,
      samples: 5,
      bound: null,
    })
  })

  it('prend l’allure de repli faute de réponses assez nombreuses', () => {
    const few = statsOf(times(ARCADE_RULES.minAnswers - 1, answer(true, 900)))
    expect(arcadePace(few, 4650)).toMatchObject({ reactionMs: 4650, source: 'default' })
    expect(arcadePace(EMPTY_STATS, 7000)).toMatchObject({ reactionMs: 7000, source: 'default' })
    // Des erreurs ne font pas une moyenne.
    const wrong = statsOf(times(20, answer(false, 900)))
    expect(arcadePace(wrong, 4650).source).toBe('default')
  })

  it('reste dans les allures du jeu', () => {
    const blazing = statsOf(times(10, answer(true, 200)))
    const sluggish = statsOf(times(10, answer(true, 20_000)))
    expect(arcadePace(blazing, 4650)).toMatchObject({
      reactionMs: ARCADE_RULES.minReactionMs,
      bound: 'fastest',
    })
    expect(arcadePace(sluggish, 4650)).toMatchObject({
      reactionMs: ARCADE_RULES.maxReactionMs,
      bound: 'slowest',
    })
  })
})

describe('arcade : niveau', () => {
  it('dure une minute sur tout le manche, autant de notes qu’en permet l’allure', () => {
    const level = arcadeLevel(2000)
    expect(level).toMatchObject({
      id: ARCADE_LEVEL_ID,
      title: 'Arcade',
      durationMs: 60_000,
      frets: { min: 1, max: 12 },
      strings: [0, 1, 2, 3, 4, 5],
      targetCount: notesForPace(60_000, 2000),
    })
    expect(level.targetCount).toBe(25)
    expect(level.naturalsOnly).toBeUndefined()
    expect(level.modifiers).toBeUndefined()
  })

  it('se gagne tout juste à l’allure visée, sans erreur', () => {
    for (const reactionMs of [700, 1200, 2000, 3200, 4650, 9500]) {
      const level = arcadeLevel(reactionMs)
      // L'allure de la partie, à l'arrondi du nombre de notes près.
      expect(Math.abs(maxAverageReactionMs(level) - reactionMs)).toBeLessThan(reactionMs * 0.1)
      // Plus le joueur est vif, plus la minute compte de notes.
      expect(
        level.targetCount * reactionMs + (level.targetCount - 1) * GAME_FEEL.holdAfterCorrectMs,
      ).toBeLessThan(60_000 + reactionMs)
    }
    expect(arcadeLevel(1000).targetCount).toBeGreaterThan(arcadeLevel(2000).targetCount)
  })

  it('note ses étoiles comme un niveau du monde de même allure', () => {
    const level = arcadeLevel(2000)
    expect(level.rating).toEqual(paceRating(60_000, level.targetCount, 2000))
  })

  it('suit le monde en cours : allure de repli, et pas de dièse aux paliers naturels', () => {
    const beginner = arcadeSetup(EMPTY_STATS, INITIATION)
    expect(beginner.pace).toMatchObject({ source: 'default', reactionMs: 9500 })
    expect(beginner.level.naturalsOnly).toBe(true)
    const intermediate = arcadeSetup(EMPTY_STATS, WORLD)
    expect(intermediate.pace.reactionMs).toBe(4650)
    expect(intermediate.level.naturalsOnly).toBeUndefined()
  })
})

describe('arcade : partie', () => {
  it('se joue hors du monde, sans perdre son niveau au départ', () => {
    const level = arcadeLevel(2000)
    let state = createInitialState(ARCADE_LEVEL_INDEX, level)
    expect(state.level).toBe(level)
    state = gameReducer(state, { type: 'prepare', now: 0 })
    expect(state.level).toBe(level)
    state = gameReducer(state, {
      type: 'start',
      now: 3000,
      challenge: { id: 1, stringIndex: 0, fret: 1, pc: 5 },
    })
    expect(state).toMatchObject({ phase: 'playing', levelIndex: ARCADE_LEVEL_INDEX, level })
  })

  it('se recale sur la moyenne qu’une partie vient de nourrir', () => {
    // Un joueur moyen (1,2 s de réaction médiane) joue une partie : sa moyenne
    // cale la suivante à peu près sur son allure.
    const played = simulateClassicGame(PLAYER_PROFILES.average, 11)
    const stats = played.results.reduce((current, result) => {
      const a = answerOf(result)
      return a ? recordAnswer(current, 'simulée', a) : current
    }, EMPTY_STATS)
    const pace = arcadePace(stats, 4650)
    expect(pace.source).toBe('average')
    expect(pace.reactionMs).toBeGreaterThan(900)
    expect(pace.reactionMs).toBeLessThan(2000)
  })

  it('se gagne une partie sur deux environ, à l’allure de chacun (joueurs simulés)', () => {
    // Chaque joueur nourrit d'abord sa moyenne d'une partie, puis joue l'arcade qu'elle cale.
    const winRate = (profile: (typeof PLAYER_PROFILES)[keyof typeof PLAYER_PROFILES]) => {
      const games = 60
      let wins = 0
      for (let seed = 1; seed <= games; seed++) {
        const warmUp = simulateClassicGame(profile, seed * 2)
        const stats = warmUp.results.reduce((current, result) => {
          const a = answerOf(result)
          return a ? recordAnswer(current, 'échauffement', a) : current
        }, EMPTY_STATS)
        const level = arcadeLevel(arcadePace(stats, 4650).reactionMs)
        if (simulateClassicGame(profile, seed * 2 + 1, 0, level).phase === 'won') wins++
      }
      return wins / games
    }
    for (const profile of [PLAYER_PROFILES.average, PLAYER_PROFILES.good]) {
      const rate = winRate(profile)
      expect(rate).toBeGreaterThan(0.25)
      expect(rate).toBeLessThan(0.75)
    }
  })

  it('départage le joueur : plus vif que l’allure visée, il gagne ; plus lent, il perd', () => {
    const { average } = PLAYER_PROFILES
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8]
    const outcomes = (reactionMs: number) =>
      seeds.map((seed) => simulateClassicGame(average, seed, 0, arcadeLevel(reactionMs)).phase)
    // Bien plus lente que lui, l'arcade se gagne ; bien plus rapide, elle se perd.
    expect(outcomes(3000).every((phase) => phase === 'won')).toBe(true)
    expect(outcomes(ARCADE_RULES.minReactionMs).every((phase) => phase === 'lost')).toBe(true)
    // Une victoire se note en étoiles.
    const won = simulateClassicGame(average, 1, 0, arcadeLevel(3000))
    expect(rateGame(won).stars).toBeGreaterThan(0)
  })
})
