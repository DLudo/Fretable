import { describe, expect, it } from 'vitest'

import { INITIATION_RULES } from '@/game/config'
import {
  DEFAULT_FINGERS,
  EMPTY_HINTS,
  hintKey,
  hintLevel,
  hintOpacityAt,
  NATURAL_PCS,
  naturalsOn,
  opacityOfLevel,
  parseHints,
  prologueRuns,
  recordHint,
} from '@/game/initiation'
import { DEFAULT_KEY_BINDINGS } from '@/game/input/keymap'
import { isSharp } from '@/game/music/notes'

const frets = (stringIndex: number) => prologueRuns()[stringIndex].notes.map((note) => note.fret)

describe('prologue : notes naturelles, corde par corde', () => {
  it('ouvre sur la corde de La, de Do (case 3) à La (case 12), puis Mi grave, Ré, Sol, Si et Mi aigu', () => {
    const runs = prologueRuns()
    expect(runs.map((run) => run.name)).toEqual(['La', 'Mi grave', 'Ré', 'Sol', 'Si', 'Mi aigu'])
    expect(runs[0].notes.map((note) => note.pc)).toEqual([0, 2, 4, 5, 7, 9])
    expect(frets(0)).toEqual([3, 5, 7, 8, 10, 12])
  })

  it('révèle toutes les notes naturelles des autres cordes, cases 1 à 12', () => {
    expect(frets(1)).toEqual([1, 3, 5, 7, 8, 10, 12])
    expect(frets(2)).toEqual([2, 3, 5, 7, 9, 10, 12])
    expect(frets(3)).toEqual([2, 4, 5, 7, 9, 10, 12])
    expect(frets(4)).toEqual([1, 3, 5, 6, 8, 10, 12])
    expect(frets(5)).toEqual([1, 3, 5, 7, 8, 10, 12])
    for (const run of prologueRuns()) {
      expect(run.notes.every((note) => !isSharp(note.pc))).toBe(true)
      expect(run.notes.every((note) => note.stringIndex === run.stringIndex)).toBe(true)
    }
    expect(naturalsOn(0, 13)).toEqual([])
  })

  it('pose annulaire, majeur et index gauches sur q s d, index, majeur, annulaire et petit doigt droits sur j k l m', () => {
    expect(Object.keys(DEFAULT_FINGERS)).toEqual(
      NATURAL_PCS.map((pc) => DEFAULT_KEY_BINDINGS.notes[pc]!.key),
    )
    expect(Object.values(DEFAULT_FINGERS)).toEqual([
      { hand: 'left', finger: 'ring' },
      { hand: 'left', finger: 'middle' },
      { hand: 'left', finger: 'index' },
      { hand: 'right', finger: 'index' },
      { hand: 'right', finger: 'middle' },
      { hand: 'right', finger: 'ring' },
      { hand: 'right', finger: 'pinky' },
    ])
  })
})

describe('noms qui s’estompent', () => {
  const key = hintKey(1, 3)
  const { hintLevels, hintOpacity } = INITIATION_RULES

  it('affiche le nom d’une case jamais jouée, faiblement', () => {
    expect(hintLevel(EMPTY_HINTS, key)).toBe(hintLevels)
    expect(hintOpacityAt(EMPTY_HINTS, key)).toBe(hintOpacity[hintLevels])
    expect(hintOpacity[hintLevels]).toBeLessThan(1)
  })

  it('baisse d’un cran à chaque réussite, jusqu’à l’effacer', () => {
    let memory = EMPTY_HINTS
    const seen: number[] = []
    for (let i = 0; i < hintLevels + 1; i++) {
      memory = recordHint(memory, key, true)
      seen.push(hintOpacityAt(memory, key))
    }
    expect(seen).toEqual([...hintOpacity].reverse().slice(1).concat(0))
    expect(hintLevel(memory, key)).toBe(0)
    // Les autres cases n'en savent rien.
    expect(hintLevel(memory, hintKey(1, 5))).toBe(hintLevels)
  })

  it('rend le nom en entier après deux erreurs à la même case, sans réussite entre elles', () => {
    let memory = EMPTY_HINTS
    for (let i = 0; i < hintLevels; i++) memory = recordHint(memory, key, true)
    expect(hintOpacityAt(memory, key)).toBe(0)
    memory = recordHint(memory, key, false)
    expect(hintOpacityAt(memory, key)).toBe(0)
    // Une réussite efface l'erreur : il en faut de nouveau deux d'affilée.
    memory = recordHint(memory, key, true)
    memory = recordHint(memory, key, false)
    expect(hintLevel(memory, key)).toBe(0)
    memory = recordHint(memory, key, false)
    expect(hintLevel(memory, key)).toBe(hintLevels)
  })

  it('borne les opacités, et relit une mémoire stockée sans ce qui est illisible', () => {
    expect(opacityOfLevel(-3)).toBe(0)
    expect(opacityOfLevel(99)).toBe(hintOpacity[hintLevels])
    expect(
      parseHints(
        JSON.stringify({
          '1:3': { level: 1, misses: 0 },
          '2:5': { level: 9, misses: 7 },
          'x:1': { level: 1, misses: 0 },
          '0:1': { level: 'un', misses: 0 },
        }),
      ),
    ).toEqual({ '1:3': { level: 1, misses: 0 }, '2:5': { level: hintLevels, misses: 1 } })
    expect(parseHints('{')).toEqual(EMPTY_HINTS)
    expect(parseHints(null)).toEqual(EMPTY_HINTS)
  })
})
