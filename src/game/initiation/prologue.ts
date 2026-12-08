import { NOTATION } from '@/game/config'
import { isSharp, noteName, type PitchClass } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING, type Tuning } from '@/game/music/tuning'
import type { FretPosition } from '@/game/engine/types'

/**
 * Prologue de l'initiation : après le clavier, les notes naturelles se
 * dévoilent corde par corde, l'une après l'autre. La corde de La ouvre le
 * bal, de Do (case 3) à La (case 12), la gamme de Do dans l'ordre ; viennent
 * ensuite toutes les notes naturelles du Mi grave, puis du Ré, du Sol, du Si
 * et du Mi aigu.
 */

/** Une corde du parcours : ses notes, dans l'ordre où elles se révèlent. */
export interface PrologueRun {
  stringIndex: number
  /** Nom de la corde, pour l'annonce (« Mi grave », « La »…). */
  name: string
  notes: readonly (FretPosition & { pc: PitchClass })[]
}

/** Cordes du parcours, dans l'ordre (0 = Mi grave). */
export const PROLOGUE_STRINGS = [1, 0, 2, 3, 4, 5] as const

/** Cases jouables du manche dessiné. */
const FRETS = { min: 1, max: 12 } as const

/** La corde de La commence à Do (case 3) : la gamme de Do dans l'ordre, jusqu'au La de la case 12. */
const FIRST_FRET: Partial<Record<number, number>> = { 1: 3 }

/** Nom d'une corde à vide (« Mi grave », « La »… « Mi aigu »). */
export function openStringName(stringIndex: number, tuning: Tuning = STANDARD_TUNING): string {
  const name = noteName(pitchClassAt(tuning, stringIndex, 0), NOTATION)
  if (stringIndex === 0) return `${name} grave`
  if (stringIndex === tuning.strings.length - 1) return `${name} aigu`
  return name
}

/** Notes naturelles d'une corde, de la case `from` à la case 12. */
export function naturalsOn(
  stringIndex: number,
  from: number = FRETS.min,
  tuning: Tuning = STANDARD_TUNING,
): PrologueRun['notes'] {
  const notes: (FretPosition & { pc: PitchClass })[] = []
  for (let fret = Math.max(FRETS.min, from); fret <= FRETS.max; fret++) {
    const pc = pitchClassAt(tuning, stringIndex, fret)
    if (!isSharp(pc)) notes.push({ stringIndex, fret, pc })
  }
  return notes
}

/** Le parcours complet du prologue, corde après corde. */
export function prologueRuns(tuning: Tuning = STANDARD_TUNING): readonly PrologueRun[] {
  return PROLOGUE_STRINGS.map((stringIndex) => ({
    stringIndex,
    name: openStringName(stringIndex, tuning),
    notes: naturalsOn(stringIndex, FIRST_FRET[stringIndex], tuning),
  }))
}

/**
 * Doigts posés sur les touches par défaut : annulaire, majeur et index de la
 * main gauche sur q s d ; index, majeur, annulaire et petit doigt de la main
 * droite sur j k l m.
 */
export type Finger = 'pinky' | 'ring' | 'middle' | 'index' | 'thumb'
export type Hand = 'left' | 'right'

export const FINGER_NAMES: Record<Finger, string> = {
  pinky: 'Petit doigt',
  ring: 'Annulaire',
  middle: 'Majeur',
  index: 'Index',
  thumb: 'Pouce',
}

export const DEFAULT_FINGERS: Readonly<Record<string, { hand: Hand; finger: Finger }>> = {
  q: { hand: 'left', finger: 'ring' },
  s: { hand: 'left', finger: 'middle' },
  d: { hand: 'left', finger: 'index' },
  j: { hand: 'right', finger: 'index' },
  k: { hand: 'right', finger: 'middle' },
  l: { hand: 'right', finger: 'ring' },
  m: { hand: 'right', finger: 'pinky' },
}

/** Les sept notes naturelles, dans l'ordre des touches (Do → Si). */
export const NATURAL_PCS: readonly PitchClass[] = [0, 2, 4, 5, 7, 9, 11]
