import { describe, expect, it } from 'vitest'

import {
  createHarmony,
  formsTriad,
  isScaleRun,
  nextHarmonicPosition,
  type PositionPool,
} from '@/game/music/harmony'
import { midiAt, pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'
import { seededRandom } from '@/lib/random'

const tuning = STANDARD_TUNING

const pool = (strings: number[], min: number, max: number): PositionPool => ({
  positions: strings.flatMap((stringIndex) =>
    Array.from({ length: max - min + 1 }, (_, i) => ({ stringIndex, fret: min + i })),
  ),
})

const NECK = pool([0, 1, 2, 3, 4, 5], 1, 12)
const ONE_STRING = pool([2], 1, 12)
const BOX = pool([0, 1, 2, 3, 4, 5], 5, 8)

function play(levelPool: PositionPool, seed: number, notes = 30) {
  const random = seededRandom(seed)
  let state = createHarmony(random)
  const out: { midi: number; pc: number; key: string }[] = []
  let previous: { stringIndex: number; fret: number } | null = null
  for (let i = 0; i < notes; i++) {
    const next = nextHarmonicPosition(state, levelPool, tuning, random, previous)
    state = next.state
    previous = next.position
    out.push({
      midi: midiAt(tuning, next.position.stringIndex, next.position.fret),
      pc: pitchClassAt(tuning, next.position.stringIndex, next.position.fret),
      key: `${next.position.stringIndex}:${next.position.fret}`,
    })
  }
  return out
}

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1)

describe('fil harmonique', () => {
  it('reconnaît triades et bouts de gamme', () => {
    expect(formsTriad(0, 4, 7)).toBe(true)
    expect(formsTriad(9, 0, 4)).toBe(true)
    expect(formsTriad(0, 4, 11)).toBe(false)
    expect(isScaleRun(60, 62, 64)).toBe(true)
    expect(isScaleRun(60, 62, 60)).toBe(false)
  })

  it.each([
    ['tout le manche', NECK],
    ['une corde', ONE_STRING],
    ['une boîte', BOX],
  ])('%s : jamais deux fois la même note, toujours dans le périmètre', (_, levelPool) => {
    for (const seed of SEEDS) {
      const notes = play(levelPool, seed)
      for (let i = 1; i < notes.length; i++) expect(notes[i].pc).not.toBe(notes[i - 1].pc)
      const allowed = new Set(levelPool.positions.map((p) => `${p.stringIndex}:${p.fret}`))
      expect(notes.every((n) => allowed.has(n.key))).toBe(true)
    }
  })

  it.each([
    ['tout le manche', NECK],
    ['une corde', ONE_STRING],
    ['une boîte', BOX],
  ])(
    '%s : ni triades ni gammes, des sauts mesurés, presque tout le chromatisme',
    (_, levelPool) => {
      let triads = 0
      let runs = 0
      let windows = 0
      let distinct = 0
      const leaps: number[] = []
      for (const seed of SEEDS) {
        const notes = play(levelPool, seed)
        distinct += new Set(notes.map((n) => n.pc)).size
        for (let i = 2; i < notes.length; i++) {
          windows++
          const [a, b, c] = [notes[i - 2], notes[i - 1], notes[i]]
          if (formsTriad(a.pc as never, b.pc as never, c.pc as never)) triads++
          if (isScaleRun(a.midi, b.midi, c.midi)) runs++
        }
        for (let i = 1; i < notes.length; i++)
          leaps.push(Math.abs(notes[i].midi - notes[i - 1].midi))
      }
      leaps.sort((x, y) => x - y)
      expect(triads / windows).toBeLessThan(0.03)
      expect(runs / windows).toBeLessThan(0.03)
      expect(leaps[Math.floor(leaps.length / 2)]).toBeLessThanOrEqual(7)
      expect(leaps[Math.floor(leaps.length * 0.9)]).toBeLessThanOrEqual(12)
      // Sur 30 notes, les modulations font entendre au moins 10 des 12 notes en moyenne.
      expect(distinct / SEEDS.length).toBeGreaterThanOrEqual(10)
    },
  )

  it('couvre le manche : sur 30 notes, peu de cases redemandées', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const notes = play(NECK, seed)
      expect(new Set(notes.map((n) => n.key)).size).toBeGreaterThanOrEqual(18)
    }
  })
})
