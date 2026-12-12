import { describe, expect, it } from 'vitest'

import { createBossChart } from '@/game/boss'
import {
  beatMsOf,
  challengeLevel,
  challengeRules,
  CHALLENGES,
  MUSIC_STYLES,
  type MusicStyle,
} from '@/game/challenges'
import { STANDARD_TUNING } from '@/game/music/tuning'
import { GROOVES, STEPS_PER_BAR, steps } from '../music/grooves'
import { renderChord, renderKick, renderMetal, renderSnare } from '../music/kit'
import {
  chordRoot,
  firstStepFrom,
  musicAnchor,
  stepEvents,
  stepMsOf,
  type Instrument,
} from '../music/sequence'

const SR = 48000
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

const instruments = (song: { progression: readonly number[] }, style: MusicStyle, step: number) =>
  stepEvents(song, GROOVES[style], step).map((event) => event.instrument)

describe('musique des challenges : grooves', () => {
  it('donne un groove d’une mesure, en seize doubles croches, à chaque style', () => {
    for (const style of Object.keys(MUSIC_STYLES) as MusicStyle[]) {
      const groove = GROOVES[style]
      for (const pattern of [groove.kick, groove.snare, groove.hat, groove.guitar]) {
        expect(steps(pattern)).toHaveLength(STEPS_PER_BAR)
      }
      // Chaque mesure du groove fait sonner la guitare et la batterie.
      expect(steps(groove.guitar)).toMatch(/[xXt]/)
      expect(steps(groove.kick) + steps(groove.snare)).toMatch(/x/)
    }
    expect(() => steps('x... x...')).toThrow(RangeError)
  })

  it('part sur une cymbale avec la première note, et en remet une à chaque tour de la grille', () => {
    const song = { progression: [0, 3, 5, 1] }
    expect(instruments(song, 'groove', 0)).toContain('crash')
    expect(instruments(song, 'groove', 4 * STEPS_PER_BAR)).toContain('crash')
    expect(instruments(song, 'groove', STEPS_PER_BAR)).not.toContain('crash')
    expect(instruments(song, 'groove', 1)).not.toContain('crash')
  })

  it('suit la grille d’accords, une mesure chacun, en boucle', () => {
    const song = { progression: [0, 8, 10] }
    const chordAt = (bar: number) =>
      stepEvents(song, GROOVES.gallop, bar * STEPS_PER_BAR).find(
        (event) => event.chord !== undefined,
      )?.chord
    expect([0, 1, 2, 3, 4].map(chordAt)).toEqual([0, 8, 10, 0, 8])
  })

  it('joue une intro dépouillée avant la première note, puis lance le morceau d’un roulement', () => {
    const song = { progression: [5, 0] }
    // Deux mesures avant : la guitare pose la tonique de la grille, sans grosse caisse ni caisse claire.
    const early = Array.from({ length: STEPS_PER_BAR }, (_, i) =>
      stepEvents(song, GROOVES.death, -2 * STEPS_PER_BAR + i),
    ).flat()
    const kinds = new Set<Instrument>(early.map((event) => event.instrument))
    expect(kinds.has('kick')).toBe(false)
    expect(kinds.has('snare')).toBe(false)
    expect(early.find((event) => event.chord !== undefined)?.chord).toBe(5)
    // La dernière mesure de l'intro : un roulement de caisse claire sur son dernier temps.
    for (let i = 12; i < 16; i++) {
      expect(instruments(song, 'death', -STEPS_PER_BAR + i)).toContain('snare')
    }
  })

  it('rend des accords dans le grave d’une guitare accordée bas', () => {
    for (const challenge of CHALLENGES) {
      for (const chord of challenge.song.progression) {
        const midi = chordRoot(challenge.song.rootMidi, chord)
        expect(midi).toBeGreaterThanOrEqual(28)
        expect(midi).toBeLessThanOrEqual(47)
      }
    }
  })
})

describe('musique des challenges : synchronisation', () => {
  it('ancre le morceau sur la première note de la cadence, notes bonus intercalées mises à part', () => {
    const notes = [
      { hitAt: 1000 },
      { hitAt: 1500, bonus: true as const },
      { hitAt: 2000 },
      { hitAt: 3000, bonus: true as const, onBeat: true as const },
      { hitAt: 4000 },
    ]
    expect(musicAnchor(notes, 0, 1000)).toBe(1000)
    // Plus loin dans le combat, la même ancre.
    expect(musicAnchor(notes, 2, 1000)).toBe(1000)
    expect(musicAnchor(notes, 3, 1000)).toBe(1000)
    // Une reprise décale les notes encore à jouer : l'ancre suit.
    const shifted = notes.map((note, i) => (i >= 2 ? { ...note, hitAt: note.hitAt + 750 } : note))
    expect(musicAnchor(shifted, 2, 1000)).toBe(1750)
    expect(musicAnchor(notes, notes.length, 1000)).toBeNull()
  })

  it('fait tomber chaque note de chaque challenge sur une double croche du morceau, les notes du boss sur un temps', () => {
    for (const challenge of CHALLENGES) {
      const rules = challengeRules(challenge)
      const notes = createBossChart(challengeLevel(challenge), STANDARD_TUNING, seeded(4), 0, rules)
      const anchor = musicAnchor(notes, 0, rules.intervalMs)!
      const step = stepMsOf(challenge.song.bpm)
      const beat = beatMsOf(challenge)
      for (const note of notes) {
        const steps = (note.hitAt - anchor) / step
        expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6)
        if (!note.bonus || note.onBeat) {
          const beats = (note.hitAt - anchor) / beat
          expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-6)
        }
      }
    }
  })

  it('reprend au premier pas à venir', () => {
    expect(firstStepFrom(1000, 1000, 125)).toBe(0)
    expect(firstStepFrom(1001, 1000, 125)).toBe(1)
    expect(firstStepFrom(0, 1000, 125)).toBe(-8)
    expect(firstStepFrom(-10, 1000, 125)).toBe(-8)
  })
})

describe('musique des challenges : instruments', () => {
  const check = (data: Float32Array, seconds: number) => {
    expect(data.length).toBe(Math.round(SR * seconds))
    let peak = 0
    let energy = 0
    for (const value of data) {
      expect(Number.isFinite(value)).toBe(true)
      peak = Math.max(peak, Math.abs(value))
      energy += value * value
    }
    expect(peak).toBeLessThanOrEqual(1)
    expect(peak).toBeGreaterThan(0.3)
    expect(energy / data.length).toBeGreaterThan(1e-4)
  }

  it('rend une batterie sonore, sans saturer', () => {
    check(renderKick(SR), 0.32)
    check(renderSnare(SR), 0.26)
    check(renderMetal(SR, 'hat'), 0.07)
    check(renderMetal(SR, 'hatOpen'), 0.32)
    check(renderMetal(SR, 'crash'), 1.9)
  })

  it('rend une guitare rythmique, étouffée, accentuée ou en trémolo, et la même à chaque rendu', () => {
    check(renderChord(SR, 40, 'chug'), 0.2)
    check(renderChord(SR, 40, 'accent'), 1.8)
    check(renderChord(SR, 37, 'tremolo'), 0.14)
    expect(renderChord(SR, 40, 'chug')).toEqual(renderChord(SR, 40, 'chug'))
    // L'accord accentué sonne bien plus longtemps que l'étouffé.
    const tail = (data: Float32Array) => {
      let last = 0
      data.forEach((value, i) => {
        if (Math.abs(value) > 0.02) last = i
      })
      return last / SR
    }
    expect(tail(renderChord(SR, 40, 'accent'))).toBeGreaterThan(
      3 * tail(renderChord(SR, 40, 'chug')),
    )
  })
})
