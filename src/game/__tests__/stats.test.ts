import { beforeEach, describe, expect, it, vi } from 'vitest'

import { STATS_RULES } from '@/game/config'
import type { GuessResult } from '@/game/engine/types'
import { LEVELS } from '@/game/levels/levels'
import {
  answerOf,
  boardPositions,
  EMPTY_STATS,
  masteryOf,
  positionKey,
  readStats,
  recordAnswer,
  rememberAnswer,
  resetStats,
  summarize,
  weakestPositions,
  type Answer,
  type FretboardStats,
} from '@/game/stats'

const at = (correct: boolean, reactionMs: number | null, stringIndex = 2, fret = 5): Answer => ({
  stringIndex,
  fret,
  correct,
  reactionMs,
})
const play = (answers: readonly Answer[], stats: FretboardStats = EMPTY_STATS) =>
  answers.reduce(recordAnswer, stats)
const entry = (stats: FretboardStats, stringIndex = 2, fret = 5) =>
  stats.positions[positionKey({ stringIndex, fret })]

describe('carte du manche : réponses retenues', () => {
  it('compte les réponses de toujours et ne garde que les dernières', () => {
    const answers = Array.from({ length: STATS_RULES.window + 4 }, (_, i) => at(i % 2 === 0, 1000))
    const stats = play(answers)
    expect(entry(stats)).toMatchObject({
      attempts: STATS_RULES.window + 4,
      correct: (STATS_RULES.window + 4) / 2,
      correctMs: ((STATS_RULES.window + 4) / 2) * 1000,
    })
    expect(entry(stats).recent).toHaveLength(STATS_RULES.window)
  })

  it('retient les notes de la partie, temps écoulé compris, mais pas le parcours de gamme', () => {
    const result = (overrides: Partial<GuessResult>): GuessResult => ({
      id: 1,
      challenge: { id: 1, stringIndex: 3, fret: 7, pc: 2 },
      guess: 2,
      correct: true,
      streak: 1,
      at: 0,
      reactionMs: 900,
      basePoints: 600,
      multiplier: 1,
      points: 600,
      comboTriggered: false,
      assisted: false,
      ...overrides,
    })
    expect(answerOf(result({}))).toEqual(at(true, 900, 3, 7))
    expect(answerOf(result({ guess: null, correct: false, reactionMs: null }))).toEqual(
      at(false, null, 3, 7),
    )
    expect(answerOf(result({ bonus: 'triad' }))).not.toBeNull()
    expect(answerOf(result({ bonus: 'scale' }))).toBeNull()
  })
})

describe('maîtrise d’une case', () => {
  it('reste « à confirmer » tant que les réponses sont trop peu nombreuses', () => {
    expect(masteryOf(undefined)).toBeNull()
    const few = play(Array.from({ length: STATS_RULES.minAttempts - 1 }, () => at(true, 800)))
    expect(masteryOf(entry(few))?.level).toBe('unsettled')
  })

  it('est maîtrisée à 8 réponses justes sur 10, trouvées en une seconde au plus', () => {
    const answers = [
      ...Array.from({ length: 8 }, () => at(true, 900)),
      at(false, null),
      at(false, 1500),
    ]
    const mastery = masteryOf(entry(play(answers)))
    expect(mastery).toMatchObject({ accuracy: 0.8, averageMs: 900, speed: 1, score: 1 })
    expect(mastery?.level).toBe('mastered')
  })

  it('reste en progrès à 7 sur 10, même vif', () => {
    const answers = [
      ...Array.from({ length: 7 }, () => at(true, 800)),
      ...Array.from({ length: 3 }, () => at(false, null)),
    ]
    const mastery = masteryOf(entry(play(answers)))
    expect(mastery?.score).toBeCloseTo(0.7 / STATS_RULES.masteredAccuracy)
    expect(mastery?.level).toBe('learning')
  })

  it('reste en progrès sans faute au-delà d’une seconde', () => {
    const mastery = masteryOf(entry(play(Array.from({ length: 10 }, () => at(true, 1200)))))
    expect(mastery?.accuracy).toBe(1)
    expect(mastery?.speed).toBeCloseTo(
      (STATS_RULES.slowMs - 1200) / (STATS_RULES.slowMs - STATS_RULES.fastMs),
    )
    expect(mastery?.level).toBe('learning')
  })

  it('juge une case sur son point faible : lente ou peu sûre, elle est fragile', () => {
    // Sans faute, mais plus de 2 s en moyenne.
    const slow = masteryOf(entry(play(Array.from({ length: 5 }, () => at(true, 2500)))))
    expect(slow?.level).toBe('weak')
    // Vive, mais à peine plus d'une réponse juste sur trois.
    const unsure = play([at(false, 2000), at(false, null), at(true, 700), at(false, 900)])
    const mastery = masteryOf(entry(unsure))
    expect(mastery?.accuracy).toBe(0.25)
    expect(mastery?.averageMs).toBe(700)
    expect(mastery?.level).toBe('weak')
  })

  it('suit le niveau actuel : de bonnes réponses récentes effacent un mauvais début', () => {
    const bad = Array.from({ length: STATS_RULES.window }, () => at(false, null))
    const good = Array.from({ length: STATS_RULES.window }, () => at(true, 1000))
    expect(masteryOf(entry(play([...bad, ...good])))?.level).toBe('mastered')
  })
})

describe('résumé de la carte', () => {
  const positions = boardPositions(LEVELS)

  it('couvre toutes les cases que les niveaux demandent', () => {
    expect(positions).toHaveLength(6 * 12)
    expect(positions[0]).toEqual({ stringIndex: 0, fret: 1 })
  })

  it('totalise réponses, réussite, temps moyen et cases maîtrisées', () => {
    const stats = play([
      ...Array.from({ length: 4 }, () => at(true, 1000, 0, 1)),
      at(true, 3000, 1, 2),
      at(false, null, 1, 2),
    ])
    expect(summarize(stats, positions)).toEqual({
      answers: 6,
      accuracy: 5 / 6,
      averageMs: (4 * 1000 + 3000) / 5,
      played: 2,
      mastered: 1,
      total: 72,
    })
    expect(summarize(EMPTY_STATS, positions)).toMatchObject({ answers: 0, accuracy: null })
  })

  it('désigne les cases fragiles à travailler, de la plus faible à la moins faible', () => {
    const stats = play([
      ...Array.from({ length: 3 }, () => at(false, null, 0, 1)),
      ...Array.from({ length: 3 }, () => at(true, 1500, 0, 2)),
      ...Array.from({ length: 3 }, () => at(true, 1000, 0, 3)),
      at(false, null, 0, 4),
    ])
    expect(weakestPositions(stats, positions, 3)).toEqual([
      { stringIndex: 0, fret: 1 },
      { stringIndex: 0, fret: 2 },
    ])
  })
})

describe('stockage des statistiques', () => {
  const store = new Map<string, string>()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  })

  beforeEach(() => {
    store.clear()
    resetStats()
  })

  it('retient chaque réponse et la conserve', () => {
    rememberAnswer(at(true, 900))
    rememberAnswer(at(false, null))
    expect(entry(readStats())).toMatchObject({ attempts: 2, correct: 1 })
    expect(JSON.parse(store.get('fretable.stats.v1')!).positions['2:5'].attempts).toBe(2)
  })

  it('écarte ce qui est illisible dans le stockage', () => {
    store.set(
      'fretable.stats.v1',
      JSON.stringify({
        positions: {
          '2:5': {
            attempts: 3,
            correct: 9,
            correctMs: 2000,
            recent: [[1, 900], [2, 5], 'x', [0, null]],
          },
          'pas une case': { attempts: 1 },
          '1:1': { attempts: -4 },
        },
      }),
    )
    rememberAnswer(at(true, 1100, 0, 1))
    const stats = readStats()
    expect(Object.keys(stats.positions).sort()).toEqual(['0:1', '2:5'])
    expect(entry(stats)).toEqual({
      attempts: 3,
      correct: 3,
      correctMs: 2000,
      recent: [
        [1, 900],
        [0, null],
      ],
    })
  })
})
