import type { LevelConfig } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { midiAt, pitchClassAt, type Tuning } from '@/game/music/tuning'
import type { Challenge, FretPosition } from './types'

export type Random = () => number

export function pick<T>(items: readonly T[], random: Random): T {
  return items[Math.floor(random() * items.length) % items.length]
}

/**
 * Tire une nouvelle note au hasard dans le périmètre du niveau.
 * Évite de reproposer la même note (classe de hauteur) que la précédente,
 * ce qui rendrait la manche triviale.
 */
export function createChallenge(
  id: number,
  level: LevelConfig,
  tuning: Tuning,
  random: Random,
  previous?: Challenge | null,
): Challenge {
  const frets = Array.from(
    { length: level.frets.max - level.frets.min + 1 },
    (_, i) => level.frets.min + i,
  )
  let candidate: Challenge | null = null
  for (let attempt = 0; attempt < 32; attempt++) {
    const stringIndex = pick(level.strings, random)
    const fret = pick(frets, random)
    candidate = { id, stringIndex, fret, pc: pitchClassAt(tuning, stringIndex, fret) }
    if (!previous || candidate.pc !== previous.pc) return candidate
  }
  return candidate!
}

/**
 * Note tirée parmi des cases imposées (la partition) plutôt que dans tout le
 * périmètre du niveau, avec la même règle : jamais deux fois de suite la même note.
 */
export function createChallengeAmong(
  id: number,
  positions: readonly FretPosition[],
  tuning: Tuning,
  random: Random,
  previous?: Challenge | null,
): Challenge {
  let candidate: Challenge | null = null
  for (let attempt = 0; attempt < 32; attempt++) {
    const { stringIndex, fret } = pick(positions, random)
    candidate = { id, stringIndex, fret, pc: pitchClassAt(tuning, stringIndex, fret) }
    if (!previous || candidate.pc !== previous.pc) return candidate
  }
  return candidate!
}

/**
 * Note imposée par le coup de pouce : même classe de hauteur que `pc`, à un
 * autre endroit du manche que la note précédente quand c'est possible (ou au
 * même endroit si `samePosition`).
 */
export function createAssistChallenge(
  id: number,
  level: LevelConfig,
  tuning: Tuning,
  random: Random,
  pc: PitchClass,
  previous: Challenge | null,
  samePosition = false,
): Challenge {
  if (samePosition && previous && previous.pc === pc) {
    return { id, stringIndex: previous.stringIndex, fret: previous.fret, pc, assist: true }
  }
  const positions: Array<{ stringIndex: number; fret: number }> = []
  for (const stringIndex of level.strings) {
    for (let fret = level.frets.min; fret <= level.frets.max; fret++) {
      if (pitchClassAt(tuning, stringIndex, fret) !== pc) continue
      if (previous && previous.stringIndex === stringIndex && previous.fret === fret) continue
      positions.push({ stringIndex, fret })
    }
  }
  const spot =
    positions.length > 0
      ? pick(positions, random)
      : (previous ?? { stringIndex: level.strings[0], fret: level.frets.min })
  return { id, stringIndex: spot.stringIndex, fret: spot.fret, pc, assist: true }
}

/** Cases jouables du manche dessiné (cases 1 à 12), toutes cordes. */
const NECK_FRETS = { min: 1, max: 12 }

/**
 * Tuner : la note ratée revient une octave plus haut ou plus bas, à une autre
 * case. Cherchée d'abord dans le périmètre du niveau, puis sur tout le manche
 * (un niveau d'une seule corde n'a pas d'octave à portée) ; `null` sans
 * octave jouable.
 */
export function createOctaveChallenge(
  id: number,
  level: Pick<LevelConfig, 'strings' | 'frets'>,
  tuning: Tuning,
  random: Random,
  missed: Pick<Challenge, 'stringIndex' | 'fret' | 'pc'>,
): Challenge | null {
  const midi = midiAt(tuning, missed.stringIndex, missed.fret)
  const octaves = (strings: readonly number[], frets: { min: number; max: number }) => {
    const found: Challenge[] = []
    for (const stringIndex of strings) {
      for (let fret = frets.min; fret <= frets.max; fret++) {
        const delta = midiAt(tuning, stringIndex, fret) - midi
        if (delta !== 12 && delta !== -12) continue
        found.push({
          id,
          stringIndex,
          fret,
          pc: missed.pc,
          octave: delta > 0 ? 'up' : 'down',
        })
      }
    }
    return found
  }
  const inLevel = octaves(level.strings, level.frets)
  const candidates =
    inLevel.length > 0
      ? inLevel
      : octaves(
          tuning.strings.map((_, i) => i),
          NECK_FRETS,
        )
  return candidates.length > 0 ? pick(candidates, random) : null
}

/**
 * Le tuner peut-il faire revenir cette note ratée ? Seulement une note
 * ordinaire (ni triade, ni parcours, ni coup de pouce), et pas une note déjà
 * revenue : il ne s'enchaîne pas.
 */
export function tunerCanRetry(
  result: { correct: boolean; challenge: Challenge },
  assist: unknown,
): boolean {
  const { challenge } = result
  return (
    !result.correct &&
    assist === null &&
    !challenge.triad &&
    !challenge.scale &&
    !challenge.assist &&
    !challenge.octave
  )
}
