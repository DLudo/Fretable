import { describe, expect, it } from 'vitest'

import { COMBO_RULES, ITEM_RULES } from '@/game/config'
import { createChallengeAmong } from '@/game/engine/challenge'
import { retainedScore } from '@/game/engine/rating'
import { gameReducer } from '@/game/engine/reducer'
import { NO_PERKS, type Challenge, type GameState } from '@/game/engine/types'
import { CONSUMABLES, itemInfo } from '@/game/items'
import { LEVELS } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'
import {
  boardPositions,
  EMPTY_STATS,
  partitionPositions,
  recordAnswer,
  type Answer,
} from '@/game/stats'

import { testState } from './fixtures'

const PARTITION = [
  { stringIndex: 0, fret: 1 },
  { stringIndex: 2, fret: 5 },
]
const note = (id: number, stringIndex: number, fret: number): Challenge => ({
  id,
  stringIndex,
  fret,
  pc: pitchClassAt(STANDARD_TUNING, stringIndex, fret),
})

/** Partie scriptée avec une partition : chaque note reçoit sa réponse `reaction` ms après son apparition. */
function scripted(
  plays: Array<{ at: [number, number]; reaction: number; correct?: boolean }>,
): GameState[] {
  let t = 1000
  const [first] = plays
  let s = gameReducer(testState(), {
    type: 'start',
    now: t,
    challenge: note(1, ...first.at),
    perks: { ...NO_PERKS, partition: PARTITION },
  })
  const states: GameState[] = []
  plays.forEach(({ reaction, correct = true }, i) => {
    const target = s.challenge!
    t += reaction
    const pc = (correct ? target.pc : (target.pc + 1) % 12) as PitchClass
    s = gameReducer(s, { type: 'guess', pc, now: t })
    states.push(s)
    t += 400
    const next = plays[i + 1]
    if (next) s = gameReducer(s, { type: 'next', challenge: note(i + 2, ...next.at), now: t })
  })
  return states
}

describe('partition', () => {
  it('double chaque note de la partition trouvée, et elle seule', () => {
    const [inside, outside, missed] = scripted([
      { at: [0, 1], reaction: 1500 },
      { at: [4, 7], reaction: 1500 },
      { at: [2, 5], reaction: 1500, correct: false },
    ])
    expect(inside.lastResult).toMatchObject({ multiplier: 2, points: 800, partition: true })
    expect(outside.lastResult).toMatchObject({ multiplier: 1, points: 400 })
    expect(outside.lastResult?.partition).toBeUndefined()
    expect(missed.lastResult).toMatchObject({ points: 0 })
    expect(missed.lastResult?.partition).toBeUndefined()
  })

  it('ne s’ajoute pas au combo : une note vaut au plus double', () => {
    const states = scripted([
      { at: [4, 7], reaction: 800 },
      { at: [4, 8], reaction: 800 },
      { at: [4, 9], reaction: 800 },
      { at: [0, 1], reaction: 800 },
    ])
    const last = states.at(-1)!
    expect(last.combo).not.toBeNull()
    expect(last.lastResult).toMatchObject({ multiplier: 2, points: 1200 })
    // Le combo l'aurait doublée de toute façon : la partition n'y est pour rien.
    expect(last.lastResult?.partition).toBeUndefined()
    expect(ITEM_RULES.partition.multiplier).toBeLessThanOrEqual(COMBO_RULES.multiplier)
  })

  it('reste hors des étoiles : la notation retient le score sans elle', () => {
    const [doubled, plain] = scripted([
      { at: [0, 1], reaction: 1500 },
      { at: [4, 7], reaction: 1500 },
    ])
    expect(plain.score).toBe(800 + 400)
    expect(retainedScore(plain.results)).toBe(400 + 400)
    expect(doubled.lastResult?.partition).toBe(true)
  })

  it('tire les notes parmi ses cases, sans répéter la note précédente', () => {
    let previous: Challenge | null = null
    let seed = 1
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let id = 1; id <= 40; id++) {
      const next = createChallengeAmong(id, PARTITION, STANDARD_TUNING, random, previous)
      expect(PARTITION).toContainEqual({ stringIndex: next.stringIndex, fret: next.fret })
      if (previous) expect(next.pc).not.toBe(previous.pc)
      previous = next
    }
  })
})

describe('composition d’une partition', () => {
  const positions = boardPositions(LEVELS)
  const answers = (stringIndex: number, fret: number, correct: boolean, ms: number | null, n = 3) =>
    Array.from({ length: n }, (): Answer => ({ stringIndex, fret, correct, reactionMs: ms }))

  it('prend les cases les plus fragiles, puis des cases neuves, puis les maîtrisées', () => {
    const stats = [
      ...answers(0, 1, true, 1000), // maîtrisée
      ...answers(0, 2, false, null), // la plus fragile
      ...answers(0, 3, true, 1500), // en progrès
    ].reduce((stats, answer) => recordAnswer(stats, 'partie', answer), EMPTY_STATS)
    const chosen = partitionPositions(stats, positions, ITEM_RULES.partition.notes, () => 0.5)
    expect(chosen).toHaveLength(ITEM_RULES.partition.notes)
    expect(chosen.slice(0, 2)).toEqual([
      { stringIndex: 0, fret: 2 },
      { stringIndex: 0, fret: 3 },
    ])
    expect(chosen).not.toContainEqual({ stringIndex: 0, fret: 1 })
    // Toutes les cases jouées, faute de mieux : la maîtrisée vient en dernier.
    const tiny = [
      { stringIndex: 0, fret: 1 },
      { stringIndex: 0, fret: 2 },
    ]
    expect(partitionPositions(stats, tiny, 3)).toEqual([
      { stringIndex: 0, fret: 2 },
      { stringIndex: 0, fret: 1 },
    ])
  })

  it('se compose de cases neuves pour un joueur sans statistiques', () => {
    const chosen = partitionPositions(EMPTY_STATS, positions, ITEM_RULES.partition.notes)
    expect(new Set(chosen.map((p) => `${p.stringIndex}:${p.fret}`)).size).toBe(
      ITEM_RULES.partition.notes,
    )
  })
})

describe('partition en boutique', () => {
  it('est un consommable à son prix', () => {
    expect(CONSUMABLES.map((item) => item.id)).toContain('partition')
    expect(itemInfo('partition')).toMatchObject({
      kind: 'consumable',
      name: 'Partoche de l’enfer',
      price: 20_000,
    })
  })
})
