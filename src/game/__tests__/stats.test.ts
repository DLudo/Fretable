import { beforeEach, describe, expect, it, vi } from 'vitest'

import { STATS_RULES } from '@/game/config'
import type { GuessResult } from '@/game/engine/types'
import { LEVELS } from '@/game/levels/levels'
import {
  answerOf,
  attemptsByPosition,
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
const times = (n: number, answer: Answer) => Array.from({ length: n }, () => answer)
/** Joue des réponses dans une même partie, à la suite de `stats`. */
const play = (answers: readonly Answer[], stats: FretboardStats = EMPTY_STATS, gameId = 'partie') =>
  answers.reduce((current, answer) => recordAnswer(current, gameId, answer), stats)
/** Joue des parties successives (une liste de réponses chacune). */
const games = (rounds: readonly (readonly Answer[])[], stats: FretboardStats = EMPTY_STATS) =>
  rounds.reduce((current, answers, i) => play(answers, current, `partie-${i}`), stats)
const mastery = (stats: FretboardStats, stringIndex = 2, fret = 5) =>
  masteryOf(attemptsByPosition(stats).get(positionKey({ stringIndex, fret })))

describe('carte du manche : réponses retenues', () => {
  it('regroupe les réponses par partie et ne garde que les dernières parties', () => {
    const stats = games(
      Array.from({ length: STATS_RULES.games + 2 }, (_, i) => [
        at(true, 900),
        at(i % 2 === 0, 1000),
      ]),
    )
    expect(stats.games.map((game) => game.id)).toEqual(
      Array.from({ length: STATS_RULES.games }, (_, i) => `partie-${i + 2}`),
    )
    expect(stats.games[0].answers).toEqual([
      [2, 5, 1, 900],
      [2, 5, 1, 1000],
    ])
    expect(attemptsByPosition(stats).get('2:5')).toHaveLength(2 * STATS_RULES.games)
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
    expect(mastery(EMPTY_STATS)).toBeNull()
    expect(mastery(play(times(STATS_RULES.minAttempts - 1, at(true, 800))))?.level).toBe(
      'unsettled',
    )
  })

  it('est maîtrisée à 8 réponses justes sur 10, trouvées en une seconde au plus', () => {
    const stats = play([...times(8, at(true, 900)), at(false, null), at(false, 1500)])
    expect(mastery(stats)).toMatchObject({ accuracy: 0.8, averageMs: 900, speed: 1, score: 1 })
    expect(mastery(stats)?.level).toBe('mastered')
  })

  it('reste en progrès à 7 sur 10, même vif', () => {
    const stats = play([...times(7, at(true, 800)), ...times(3, at(false, null))])
    expect(mastery(stats)?.score).toBeCloseTo(0.7 / STATS_RULES.masteredAccuracy)
    expect(mastery(stats)?.level).toBe('learning')
  })

  it('reste en progrès sans faute au-delà d’une seconde', () => {
    const stats = play(times(10, at(true, 1200)))
    expect(mastery(stats)?.accuracy).toBe(1)
    expect(mastery(stats)?.speed).toBeCloseTo(
      (STATS_RULES.slowMs - 1200) / (STATS_RULES.slowMs - STATS_RULES.fastMs),
    )
    expect(mastery(stats)?.level).toBe('learning')
  })

  it('juge une case sur son point faible : lente ou peu sûre, elle est fragile', () => {
    // Sans faute, mais plus de 2 s en moyenne.
    expect(mastery(play(times(5, at(true, 2500))))?.level).toBe('weak')
    // Vive, mais à peine plus d'une réponse juste sur trois.
    const unsure = mastery(play([at(false, 2000), at(false, null), at(true, 700), at(false, 900)]))
    expect(unsure).toMatchObject({ accuracy: 0.25, averageMs: 700, level: 'weak' })
  })

  it('fait la moyenne des parties retenues', () => {
    const stats = games([times(4, at(true, 800)), times(4, at(true, 1200))])
    expect(mastery(stats)).toMatchObject({ samples: 8, accuracy: 1, averageMs: 1000 })
    expect(mastery(stats)?.level).toBe('mastered')
  })

  it('oublie les parties anciennes : un angle mort comblé depuis cesse de peser', () => {
    const blindSpot = times(10, at(false, null))
    const good = Array.from({ length: STATS_RULES.games }, () => times(2, at(true, 900)))
    // Le mauvais souvenir compte encore tant qu'il reste parmi les dernières parties…
    expect(mastery(games([blindSpot, ...good.slice(1)]))?.level).not.toBe('mastered')
    // …puis la carte ne retient que le niveau du moment.
    expect(mastery(games([blindSpot, ...good]))?.level).toBe('mastered')
  })
})

describe('résumé de la carte', () => {
  const positions = boardPositions(LEVELS)

  it('couvre toutes les cases que les niveaux demandent', () => {
    expect(positions).toHaveLength(6 * 12)
    expect(positions[0]).toEqual({ stringIndex: 0, fret: 1 })
  })

  it('totalise parties, réponses, réussite, temps moyen et cases maîtrisées', () => {
    const stats = games([
      times(4, at(true, 1000, 0, 1)),
      [at(true, 3000, 1, 2), at(false, null, 1, 2)],
    ])
    expect(summarize(stats, positions)).toEqual({
      games: 2,
      answers: 6,
      accuracy: 5 / 6,
      averageMs: (4 * 1000 + 3000) / 5,
      played: 2,
      mastered: 1,
      total: 72,
    })
    expect(summarize(EMPTY_STATS, positions)).toMatchObject({
      games: 0,
      answers: 0,
      accuracy: null,
    })
  })

  it('désigne les cases fragiles à travailler, de la plus faible à la moins faible', () => {
    const stats = play([
      ...times(3, at(false, null, 0, 1)),
      ...times(3, at(true, 1500, 0, 2)),
      ...times(3, at(true, 1000, 0, 3)),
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

  it('retient chaque réponse avec sa partie et la conserve', () => {
    rememberAnswer('a', at(true, 900))
    rememberAnswer('a', at(false, null))
    rememberAnswer('b', at(true, 700, 0, 1))
    expect(readStats().games.map((game) => [game.id, game.answers.length])).toEqual([
      ['a', 2],
      ['b', 1],
    ])
    expect(JSON.parse(store.get('fretable.stats.v1')!).games[0].answers).toEqual([
      [2, 5, 1, 900],
      [2, 5, 0, null],
    ])
  })

  it('écarte ce qui est illisible dans le stockage, et les parties en trop', () => {
    const extra = Array.from({ length: STATS_RULES.games }, (_, i) => ({
      id: `p${i}`,
      answers: [[0, 1, 1, 500]],
    }))
    store.set(
      'fretable.stats.v1',
      JSON.stringify({
        games: [
          { id: 'en-trop', answers: [[0, 1, 1, 500]] },
          { id: 'trop-vieille', answers: [[0, 1, 1, 500]] },
          'pas une partie',
          { id: '', answers: [[0, 1, 1, 500]] },
          { id: 'vide', answers: [] },
          ...extra.slice(0, -2),
          {
            id: 'abimee',
            answers: [[2, 5, 1, 900], [2, 5, 2, null], 'x', [-1, 3, 1, 500], [2, 5, 0, -3]],
          },
        ],
      }),
    )
    // L'écriture relit le stockage (l'état n'est sinon lu qu'une fois, puis tenu en mémoire).
    rememberAnswer('nouvelle', at(true, 1100, 0, 1))
    const stats = readStats()
    expect(stats.games.map((game) => game.id)).toEqual(['p0', 'p1', 'p2', 'abimee', 'nouvelle'])
    expect(stats.games.find((game) => game.id === 'abimee')?.answers).toEqual([
      [2, 5, 1, 900],
      [2, 5, 0, null],
    ])
  })

  it('reprend l’ancien format, case par case, en une seule partie', () => {
    store.set(
      'fretable.stats.v1',
      JSON.stringify({
        positions: {
          '2:5': { attempts: 12, correct: 9, correctMs: 2000, recent: [[1, 900], 'x', [0, null]] },
          'pas une case': { recent: [[1, 900]] },
          '0:1': { attempts: 1, recent: [[1, 700]] },
        },
      }),
    )
    rememberAnswer('nouvelle', at(true, 1100, 0, 1))
    expect(readStats().games[0]).toEqual({
      id: 'legacy',
      answers: [
        [2, 5, 1, 900],
        [2, 5, 0, null],
        [0, 1, 1, 700],
      ],
    })
    const saved = JSON.parse(store.get('fretable.stats.v1')!)
    expect(saved.positions).toBeUndefined()
    expect(saved.games.map((game: { id: string }) => game.id)).toEqual(['legacy', 'nouvelle'])
  })
})
