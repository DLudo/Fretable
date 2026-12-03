import type { FretPosition, TriadQuality, TriadVoicing } from './chords'
import { noteName, toPitchClass, type Notation, type PitchClass } from './notes'
import { midiAt, pitchClassAt, type Tuning } from './tuning'

/**
 * Gammes du bonus de mode : la pentatonique, la gamme complète (majeure, ou
 * mineure naturelle) sur les niveaux qui la demandent, et, avec le héros du
 * palier 1, les autres modes qui prolongent une triade majeure (lydien,
 * mixolydien) ou mineure (dorien, phrygien). Le locrien, bâti sur une triade
 * diminuée, n'a pas de triade majeure ou mineure à prolonger.
 */
export type ScaleKind = 'pentatonic' | 'diatonic' | 'lydian' | 'mixolydian' | 'dorian' | 'phrygian'

/** Modes de sept notes propres à une couleur de triade (la gamme complète mise à part). */
const MODES: Record<TriadQuality, readonly ScaleKind[]> = {
  major: ['lydian', 'mixolydian'],
  minor: ['dorian', 'phrygian'],
}

/**
 * Gammes qu'une triade de cette couleur peut ouvrir : la pentatonique, la gamme
 * complète (ionien ou éolien) et ses deux autres modes.
 */
export function scaleKindsFor(quality: TriadQuality): readonly ScaleKind[] {
  return ['pentatonic', 'diatonic', ...MODES[quality]]
}

/** Intervalles de la pentatonique, selon la couleur de la triade qu'elle prolonge. */
export const PENTATONIC_INTERVALS: Record<TriadQuality, readonly number[]> = {
  major: [0, 2, 4, 7, 9],
  minor: [0, 3, 5, 7, 10],
}

/** Intervalles de la gamme complète : majeure, ou mineure naturelle. */
export const DIATONIC_INTERVALS: Record<TriadQuality, readonly number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
}

/** Un mode ne dépend pas de la couleur demandée : il a la sienne. */
const both = (intervals: readonly number[]) => ({ major: intervals, minor: intervals })
const named = (name: string) => ({ major: name, minor: name })

const INTERVALS: Record<ScaleKind, Record<TriadQuality, readonly number[]>> = {
  pentatonic: PENTATONIC_INTERVALS,
  diatonic: DIATONIC_INTERVALS,
  lydian: both([0, 2, 4, 6, 7, 9, 11]),
  mixolydian: both([0, 2, 4, 5, 7, 9, 10]),
  dorian: both([0, 2, 3, 5, 7, 9, 10]),
  phrygian: both([0, 1, 3, 5, 7, 8, 10]),
}

/** Notes par corde dans une forme : deux pour la pentatonique, trois pour les gammes de sept notes. */
const notesPerString = (kind: ScaleKind) => (kind === 'pentatonic' ? 2 : 3)

/** Nom du genre de gamme (« pentatonique majeure », « gamme majeure », « mode dorien »…). */
const SCALE_NAME: Record<ScaleKind, Record<TriadQuality, string>> = {
  pentatonic: { major: 'pentatonique majeure', minor: 'pentatonique mineure' },
  diatonic: { major: 'gamme majeure', minor: 'gamme mineure naturelle' },
  lydian: named('mode lydien'),
  mixolydian: named('mode mixolydien'),
  dorian: named('mode dorien'),
  phrygian: named('mode phrygien'),
}

/** Nom après la fondamentale (« Do pentatonique majeure », « Do majeur », « Ré dorien »…). */
const ROOTED_NAME: Record<ScaleKind, Record<TriadQuality, string>> = {
  pentatonic: SCALE_NAME.pentatonic,
  diatonic: { major: 'majeur', minor: 'mineur naturel' },
  lydian: named('lydien'),
  mixolydian: named('mixolydien'),
  dorian: named('dorien'),
  phrygian: named('phrygien'),
}

/** Une forme de gamme sur le manche, parcourue du grave à l'aigu. */
export interface ScaleShape {
  root: PitchClass
  quality: TriadQuality
  kind: ScaleKind
  /** Notes dans l'ordre du parcours : hauteurs strictement croissantes. */
  notes: readonly FretPosition[]
}

/** « pentatonique majeure », « pentatonique mineure »… */
export function scaleKindName(quality: TriadQuality, kind: ScaleKind = 'pentatonic'): string {
  return SCALE_NAME[kind][quality]
}

/** « Do pentatonique majeure », « La pentatonique mineure »… */
export function scaleName(
  root: PitchClass,
  quality: TriadQuality,
  kind: ScaleKind = 'pentatonic',
  notation: Notation = 'solfege',
): string {
  return `${noteName(root, notation)} ${ROOTED_NAME[kind][quality]}`
}

/** Classes de hauteur de la gamme. */
export function scalePitchClasses(
  root: PitchClass,
  quality: TriadQuality,
  kind: ScaleKind = 'pentatonic',
): PitchClass[] {
  return INTERVALS[kind][quality].map((interval) => toPitchClass(root + interval))
}

/** Écart maximal (en cases) d'une forme de gamme complète : trois notes par corde étirent la main. */
const DIATONIC_MAX_SPAN = 6

/**
 * Les formes de gamme qui tiennent dans le périmètre : deux notes par corde
 * pour la pentatonique, trois pour la gamme complète, de la corde grave à la
 * corde aiguë, en suivant la gamme degré par degré. Chaque forme part d'une
 * note de la gamme sur la corde la plus grave ; on retrouve ainsi les
 * positions classiques (les cinq boîtes pentatoniques, les formes « trois
 * notes par corde »), et leurs octaves.
 */
export function scaleBoxes(
  tuning: Tuning,
  root: PitchClass,
  quality: TriadQuality,
  frets: { min: number; max: number },
  kind: ScaleKind = 'pentatonic',
): FretPosition[][] {
  const scale = new Set(scalePitchClasses(root, quality, kind))
  const perString = notesPerString(kind)
  const nextAbove = (midi: number) => {
    let m = midi + 1
    while (!scale.has(toPitchClass(m))) m++
    return m
  }
  const boxes: FretPosition[][] = []
  for (let fret = frets.min; fret <= frets.max; fret++) {
    if (!scale.has(pitchClassAt(tuning, 0, fret))) continue
    const notes: FretPosition[] = []
    let midi = midiAt(tuning, 0, fret)
    let fits = true
    for (let s = 0; s < tuning.strings.length && fits; s++) {
      for (let k = 0; k < perString; k++) {
        const f = midi - midiAt(tuning, s, 0)
        if (f < frets.min || f > frets.max) {
          fits = false
          break
        }
        notes.push({ stringIndex: s, fret: f, pc: toPitchClass(midi) })
        midi = nextAbove(midi)
      }
    }
    const span = Math.max(...notes.map((n) => n.fret)) - Math.min(...notes.map((n) => n.fret))
    if (fits && (kind === 'pentatonic' || span <= DIATONIC_MAX_SPAN)) boxes.push(notes)
  }
  return boxes
}

/** Les boîtes pentatoniques qui tiennent dans le périmètre (voir `scaleBoxes`). */
export function pentatonicBoxes(
  tuning: Tuning,
  root: PitchClass,
  quality: TriadQuality,
  frets: { min: number; max: number },
): FretPosition[][] {
  return scaleBoxes(tuning, root, quality, frets, 'pentatonic')
}

/**
 * Forme de gamme qui prolonge une triade (pentatonique, ou gamme complète) :
 * celle qui contient le plus de ses notes (à leur place exacte), la plus
 * proche d'elle à égalité.
 * Renvoie aussi l'index, dans la forme, des notes de la triade. `null` si
 * aucune boîte ne tient sur le manche.
 */
export function shapeAroundTriad(
  tuning: Tuning,
  triad: TriadVoicing,
  frets: { min: number; max: number },
  kind: ScaleKind = 'pentatonic',
): { shape: ScaleShape; accents: number[] } | null {
  const boxes = scaleBoxes(tuning, triad.root, triad.quality, frets, kind)
  if (boxes.length === 0) return null
  const center = (notes: readonly FretPosition[]) =>
    notes.reduce((sum, n) => sum + n.fret, 0) / notes.length
  const triadCenter = center(triad.notes)
  const accentsOf = (box: readonly FretPosition[]) =>
    box.flatMap((note, i) =>
      triad.notes.some((t) => t.stringIndex === note.stringIndex && t.fret === note.fret)
        ? [i]
        : [],
    )
  let best = boxes[0]
  let bestAccents = accentsOf(best)
  for (const box of boxes.slice(1)) {
    const accents = accentsOf(box)
    const better =
      accents.length > bestAccents.length ||
      (accents.length === bestAccents.length &&
        Math.abs(center(box) - triadCenter) < Math.abs(center(best) - triadCenter))
    if (better) {
      best = box
      bestAccents = accents
    }
  }
  return {
    shape: { root: triad.root, quality: triad.quality, kind, notes: best },
    accents: bestAccents,
  }
}
