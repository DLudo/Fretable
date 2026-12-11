import { describe, expect, it } from 'vitest'

import { INITIATION_RULES } from '@/game/config'
import {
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

describe('prologue : notes naturelles de la corde de La', () => {
  it('se limite à la corde de La, de Do (case 3) à La (case 12), la gamme de Do dans l’ordre', () => {
    const runs = prologueRuns()
    expect(runs.map((run) => run.name)).toEqual(['La'])
    expect(runs[0].notes.map((note) => note.pc)).toEqual([0, 2, 4, 5, 7, 9])
    expect(frets(0)).toEqual([3, 5, 7, 8, 10, 12])
  })

  it('sait lister les notes naturelles de n’importe quelle corde, cases 1 à 12', () => {
    const on = (stringIndex: number) => naturalsOn(stringIndex).map((note) => note.fret)
    expect(on(0)).toEqual([1, 3, 5, 7, 8, 10, 12])
    expect(on(2)).toEqual([2, 3, 5, 7, 9, 10, 12])
    expect(on(5)).toEqual([1, 3, 5, 7, 8, 10, 12])
    for (const stringIndex of [0, 1, 2, 3, 4, 5]) {
      const notes = naturalsOn(stringIndex)
      expect(notes.every((note) => !isSharp(note.pc))).toBe(true)
      expect(notes.every((note) => note.stringIndex === stringIndex)).toBe(true)
    }
    expect(naturalsOn(0, 13)).toEqual([])
  })

  it('range les sept notes naturelles dans l’ordre des touches, de Do à Si', () => {
    expect(NATURAL_PCS).toEqual([0, 2, 4, 5, 7, 9, 11])
    expect(NATURAL_PCS.map((pc) => DEFAULT_KEY_BINDINGS.notes[pc]!.key)).toEqual([
      'q',
      's',
      'd',
      'j',
      'k',
      'l',
      'm',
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
