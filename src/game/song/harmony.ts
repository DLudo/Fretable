import { noteName, toPitchClass, type PitchClass } from '@/game/music/notes'
import type { SongBacking, SongChord, SongText } from './song'

/*
 * Ce que le fichier MIDI dit de l'harmonie du morceau : l'accord qui sonne à
 * chaque instant (piste `CHORDS`) et la gamme de chaque section (`KEY:`).
 * L'éditeur en nomme les accords sur la grille, et le mode « auto » y puise
 * ses notes.
 */

/** Gamme d'une section : sa tonique et ses intervalles (demi-tons depuis la tonique). */
export interface SongKey {
  root: PitchClass
  intervals: readonly number[]
}

const MODES: Readonly<Record<string, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  ionian: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  'harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'melodic minor': [0, 2, 3, 5, 7, 9, 11],
  m: [0, 2, 3, 5, 7, 8, 10],
}

const LETTERS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Lit une gamme écrite comme dans le MIDI des pistes : « E phrygian », « F# locrian », « Dm ». */
export function parseKey(text: string): SongKey | null {
  const match = /^\s*([A-Ga-g])\s*([#♯b♭]?)\s*(.*?)\s*$/.exec(text)
  if (!match) return null
  const [, letter, accidental, rest] = match
  const mode = rest.toLowerCase().replace(/\s+/g, ' ') || 'major'
  const intervals = MODES[mode]
  if (!intervals) return null
  const shift = accidental === '#' || accidental === '♯' ? 1 : accidental ? -1 : 0
  return { root: toPitchClass(LETTERS[letter.toUpperCase()] + shift), intervals }
}

/** Classes de hauteur d'une gamme. */
export const keyPitchClasses = (key: SongKey): PitchClass[] =>
  key.intervals.map((interval) => toPitchClass(key.root + interval))

/** Accord qui sonne à `tick`. */
export const chordAt = (chords: readonly SongChord[], tick: number): SongChord | null =>
  chords.find((chord) => chord.tick <= tick && tick < chord.endTick) ?? null

/** Gamme en vigueur à `tick` : la dernière annoncée avant lui. */
export function keyAt(keys: readonly SongText[], tick: number): SongKey | null {
  const text = keys.filter((key) => key.tick <= tick).at(-1)?.text
  return text ? parseKey(text) : null
}

/** Nom court d'un accord, à la manière d'une grille : « Mi m », « Sol 7 », « Ré 5 ». */
export function chordLabel(chord: Pick<SongChord, 'root' | 'tones'>): string {
  const has = (interval: number) => chord.tones.includes(toPitchClass(chord.root + interval))
  const triad =
    has(4) && has(8) && !has(7)
      ? ' aug'
      : has(3) && has(6) && !has(7)
        ? ' dim'
        : has(3)
          ? ' m'
          : has(4)
            ? ''
            : has(7)
              ? ' 5'
              : ''
  const seventh = has(11)
    ? triad === ''
      ? ' maj7'
      : 'maj7'
    : has(10)
      ? triad === ''
        ? ' 7'
        : '7'
      : ''
  return `${noteName(chord.root)}${triad}${seventh}`
}

/**
 * Notes que le mode « auto » peut jouer sur un accord : les siennes ; sur un
 * power chord (fondamentale et quinte), la tierce que donne la gamme de la
 * section, qui décide de sa couleur.
 */
export function chordPool(
  chord: Pick<SongChord, 'root' | 'tones'>,
  key: SongKey | null,
): PitchClass[] {
  const tones = [...chord.tones]
  const third = [3, 4].map((i) => toPitchClass(chord.root + i))
  if (key && !tones.some((pc) => third.includes(pc))) {
    const scale = keyPitchClasses(key)
    const fitting = third.find((pc) => scale.includes(pc))
    if (fitting !== undefined) tones.push(fitting)
  }
  return tones
}

/** Fin de la partie jouable du morceau selon son MIDI : sa boucle, sinon tout le fichier. */
export function backingRange(backing: SongBacking): { start: number; end: number } | null {
  if (backing.loop) return backing.loop
  const first = backing.chords[0]
  if (!first) return null
  const end = Math.max(backing.endTick, backing.chords.at(-1)?.endTick ?? 0)
  return end > first.tick ? { start: first.tick, end } : null
}
