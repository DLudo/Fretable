import { describe, expect, it } from 'vitest'

import { createChallenge } from '@/game/engine/challenge'
import { canStartTriad } from '@/game/engine/triad'
import { createInitialState } from '@/game/engine/reducer'
import { allowsPosition } from '@/game/levels/levels'
import { isSharp } from '@/game/music/notes'
import { midiAt, pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'
import { createNeckLayout } from '@/game/fretboard/geometry'
import {
  ALL_PCS,
  BASICS_END,
  basicsStep,
  DEFAULT_PRACTICE,
  drawSequence,
  intervalCue,
  LESSONS,
  markerNaturals,
  octaveAbove,
  octaveRoots,
  parseBasics,
  parsePractice,
  practiceIssue,
  practiceLevel,
  practicePositions,
  resumeStep,
  stepCode,
  twinOf,
  type DrillNote,
  type LessonId,
} from '@/game/training'
import { seededRandom } from '@/lib/random'

const tuning = STANDARD_TUNING
const drill = (id: LessonId, seed = 7): readonly DrillNote[] =>
  LESSONS.find((lesson) => lesson.id === id)!.notes(seededRandom(seed), tuning)
const midiOf = (note: { stringIndex: number; fret: number }) =>
  midiAt(tuning, note.stringIndex, note.fret)

describe('Learning basics : le parcours', () => {
  it('compte cinq principes, chacun suivi de sa partie, puis les félicitations', () => {
    expect(LESSONS.map((lesson) => lesson.id)).toEqual([
      'open-strings',
      'intervals',
      'octaves',
      'fifth-fret',
      'markers',
    ])
    expect(BASICS_END).toBe(10)
    expect([0, 1, 2, 9, 10].map(stepCode)).toEqual(['1-1', '1-2', '2-1', '5-2', 'Fin'])
    expect(basicsStep(0)).toEqual({ kind: 'theory', lesson: LESSONS[0] })
    expect(basicsStep(3)).toEqual({ kind: 'drill', lesson: LESSONS[1] })
    expect(basicsStep(10)).toEqual({ kind: 'end' })
  })

  it('reprend à l’étape la plus lointaine, et rouvre au début un parcours achevé', () => {
    expect(resumeStep(parseBasics(null))).toBe(0)
    expect(resumeStep(parseBasics('{"reached":5}'))).toBe(5)
    expect(resumeStep(parseBasics('{"reached":10}'))).toBe(0)
    expect(parseBasics('{"reached":99}').reached).toBe(BASICS_END)
    expect(parseBasics('{"reached":"x"}').reached).toBe(0)
    expect(parseBasics('pas du json').reached).toBe(0)
  })

  it('ne tire jamais deux fois de suite la même note', () => {
    const pool = [0, 2, 4] as const
    const drawn = drawSequence(pool, 40, seededRandom(3), (pc) => pc)
    expect(drawn).toHaveLength(40)
    drawn.slice(1).forEach((pc, i) => expect(pc).not.toBe(drawn[i]))
  })

  it('dit les intervalles en tons, signés', () => {
    expect([1, 2, -1, -2, 4].map(intervalCue)).toEqual([
      '+½ ton',
      '+1 ton',
      '−½ ton',
      '−1 ton',
      '+2 tons',
    ])
  })
})

describe('Learning basics : les parties', () => {
  it('1 : les six cordes à vide dans l’ordre, puis au hasard, toujours à vide', () => {
    const notes = drill('open-strings')
    expect(notes.slice(0, 6).map((n) => n.stringIndex)).toEqual([0, 1, 2, 3, 4, 5])
    expect(notes.slice(0, 6).map((n) => n.pc)).toEqual([4, 9, 2, 7, 11, 4])
    expect(notes).toHaveLength(16)
    expect(notes.every((n) => n.fret === 0)).toBe(true)
  })

  it('2 : monte la corde de Mi grave de Mi en Mi par la formule, puis redescend', () => {
    const notes = drill('intervals')
    expect(notes.every((n) => n.stringIndex === 0)).toBe(true)
    expect(notes.map((n) => n.fret)).toEqual([0, 1, 3, 5, 7, 8, 10, 12, 10, 8, 7, 5, 3, 1, 0])
    expect(notes.slice(1, 8).map((n) => n.cue)).toEqual([
      '+½ ton',
      '+1 ton',
      '+1 ton',
      '+1 ton',
      '+½ ton',
      '+1 ton',
      '+1 ton',
    ])
    // Chaque note s'appuie sur la précédente.
    notes.slice(1).forEach((note, i) => {
      expect(note.anchor).toMatchObject({ fret: notes[i].fret })
      expect(midiOf(note) - midiOf(note.anchor!)).toBe(note.fret - notes[i].fret)
    })
    expect(notes.every((n) => !isSharp(n.pc))).toBe(true)
  })

  it('3 : chaque fondamentale, sur la corde de Mi ou de La, est suivie de son octave', () => {
    const notes = drill('octaves')
    expect(notes).toHaveLength(16)
    for (let i = 0; i < notes.length; i += 2) {
      const [root, octave] = [notes[i], notes[i + 1]]
      expect([0, 1]).toContain(root.stringIndex)
      expect(octave.stringIndex).toBe(root.stringIndex + 2)
      expect(octave.fret).toBe(root.fret + 2)
      expect(octave.pc).toBe(root.pc)
      expect(midiOf(octave) - midiOf(root)).toBe(12)
      expect(octave.anchor).toEqual({ stringIndex: root.stringIndex, fret: root.fret, pc: root.pc })
      expect(isSharp(root.pc)).toBe(false)
    }
    // Les quatre cordes graves seulement, cases 0 à 12.
    expect(notes.every((n) => n.stringIndex <= 3 && n.fret <= 12)).toBe(true)
    expect(octaveRoots().every((n) => n.fret <= 10)).toBe(true)
    // Plus haut, le Si décale l'octave d'une case.
    expect(octaveAbove({ stringIndex: 2, fret: 2 })).toMatchObject({ stringIndex: 4, fret: 5 })
    expect(octaveAbove({ stringIndex: 3, fret: 2 })).toMatchObject({ stringIndex: 5, fret: 5 })
  })

  it('4 : chaque corde à vide se retrouve à la 5e case du dessous, sauf le Si, à la 4e', () => {
    expect([1, 2, 3, 4, 5].map((s) => twinOf(s))).toEqual([
      { stringIndex: 0, fret: 5, pc: 9 },
      { stringIndex: 1, fret: 5, pc: 2 },
      { stringIndex: 2, fret: 5, pc: 7 },
      { stringIndex: 3, fret: 4, pc: 11 },
      { stringIndex: 4, fret: 5, pc: 4 },
    ])
    const notes = drill('fifth-fret')
    expect(notes).toHaveLength(20)
    expect(notes.slice(0, 10).map((n) => `${n.stringIndex}:${n.fret}`)).toEqual([
      '1:0',
      '0:5',
      '2:0',
      '1:5',
      '3:0',
      '2:5',
      '4:0',
      '3:4',
      '5:0',
      '4:5',
    ])
    for (let i = 0; i < notes.length; i += 2) {
      expect(notes[i].fret).toBe(0)
      expect(notes[i + 1].pc).toBe(notes[i].pc)
      expect(notes[i + 1].anchor?.stringIndex).toBe(notes[i].stringIndex)
    }
  })

  it('5 : la 5e case du grave à l’aigu, puis les notes naturelles des repères', () => {
    expect(markerNaturals()).toHaveLength(24)
    const notes = drill('markers')
    expect(notes).toHaveLength(20)
    expect(notes.slice(0, 6).map((n) => n.pc)).toEqual([9, 2, 7, 0, 4, 9])
    expect(notes.every((n) => [3, 5, 7, 9, 12].includes(n.fret) && !isSharp(n.pc))).toBe(true)
  })
})

describe('Custom practice', () => {
  it('pose un anneau sur chaque note et ne demande, par défaut, que les notes naturelles', () => {
    const level = practiceLevel(DEFAULT_PRACTICE)
    expect(level.targetCount).toBe(30)
    expect(level.modifiers?.ringMs).toBe(5000)
    expect(level.modifiers?.lives).toBeUndefined()
    expect(level.naturalsOnly).toBe(true)
    expect(level.notes).toBeUndefined()
    expect(level.noTriads).toBeUndefined()
  })

  it('limite le tirage aux notes privilégiées, et coupe alors les triades', () => {
    const settings = {
      ...DEFAULT_PRACTICE,
      sharps: true,
      favored: ALL_PCS.filter((pc) => pc % 2 === 1),
    }
    const level = practiceLevel(settings)
    expect(level.notes).toEqual([1, 3, 5, 7, 9, 11])
    expect(level.noTriads).toBe(true)
    const random = seededRandom(11)
    for (let id = 0; id < 50; id++) {
      const challenge = createChallenge(id, level, tuning, random)
      expect(level.notes).toContain(challenge.pc)
    }
    expect(
      practicePositions(settings).every(({ stringIndex, fret }) =>
        level.notes!.includes(pitchClassAt(tuning, stringIndex, fret)),
      ),
    ).toBe(true)
    const state = { ...createInitialState(0, level), phase: 'playing' as const }
    expect(canStartTriad(state)).toBe(false)
    expect(allowsPosition(level, 0, 1)).toBe(true) // Fa
    expect(allowsPosition(level, 0, 3)).toBe(true) // Sol
    expect(allowsPosition(level, 0, 5)).toBe(true) // La
    expect(allowsPosition(level, 0, 2)).toBe(false) // Fa♯
  })

  it('refuse une séance sans corde ou qui se devinerait', () => {
    expect(practiceIssue(DEFAULT_PRACTICE)).toBeNull()
    expect(practiceIssue({ ...DEFAULT_PRACTICE, strings: [] })).toMatch(/corde/)
    expect(practiceIssue({ ...DEFAULT_PRACTICE, favored: [0] })).toMatch(/au moins 2 notes/)
    // Dièses privilégiés, mais notes naturelles seulement : rien à demander.
    expect(practiceIssue({ ...DEFAULT_PRACTICE, favored: [1, 3] })).toMatch(/au moins 2 notes/)
    // Une case d'une corde : une seule note dans le périmètre.
    expect(practiceIssue({ ...DEFAULT_PRACTICE, strings: [0], frets: { min: 5, max: 5 } })).toMatch(
      /élargis/,
    )
  })

  it('relit des réglages stockés en écartant ce qui est illisible', () => {
    expect(parsePractice(null)).toEqual(DEFAULT_PRACTICE)
    expect(parsePractice('nimporte')).toEqual(DEFAULT_PRACTICE)
    const parsed = parsePractice(
      JSON.stringify({
        reactionMs: 2740,
        count: 50,
        lives: 3,
        sharps: true,
        favored: [11, 0, 0, 99],
        strings: [5, 2],
        frets: { min: 8, max: 4 },
        triads: false,
      }),
    )
    expect(parsed).toEqual({
      reactionMs: 2500,
      count: 50,
      lives: 3,
      sharps: true,
      favored: [0, 11],
      strings: [2, 5],
      frets: { min: 8, max: 8 },
      triads: false,
    })
    expect(parsePractice('{"count":7,"lives":2}')).toMatchObject({ count: 30, lives: null })
  })
})

describe('manche : cordes à vide', () => {
  it('place la case 0 à gauche du sillet, dans une marge élargie', () => {
    const open = createNeckLayout({ openStrings: true })
    const plain = createNeckLayout()
    expect(open.position(0, 0).x).toBeLessThan(open.nut.x0)
    expect(open.position(0, 0).x - open.markerRadius).toBeGreaterThan(open.viewBox.x)
    expect(open.viewBox.x).toBeLessThan(plain.viewBox.x)
    expect(open.position(3, 5)).toEqual(plain.position(3, 5))
    expect(plain.position(0, 0).x).toBe(0)
  })
})
