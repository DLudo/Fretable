import type { Random } from '@/game/engine/challenge'
import type { FretPosition } from '@/game/engine/types'
import { isSharp, type PitchClass } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING, type Tuning } from '@/game/music/tuning'

/**
 * Learning basics : le parcours explicatif du Training camp. Cinq principes
 * théoriques, chacun suivi d'une partie sur le manche qui le met en pratique ;
 * une partie complétée ouvre le principe suivant. Domaine pur : les notes de
 * chaque partie se tirent ici, l'écran ne fait que les jouer.
 */

/** Une case et sa note. */
export interface PlacedNote extends FretPosition {
  pc: PitchClass
}

/** Une note d'une partie du parcours. */
export interface DrillNote extends PlacedNote {
  /**
   * Note d'appui, montrée en filigrane et nommée : la précédente d'un pas
   * d'intervalle, la fondamentale d'une octave, la corde à vide d'une 5e case.
   */
  anchor?: PlacedNote
  /** Consigne de la note, posée au-dessus du manche (« +1 ton », « Octave »…). */
  cue: string
}

export type LessonId = 'open-strings' | 'intervals' | 'octaves' | 'fifth-fret' | 'markers'

export interface Lesson {
  id: LessonId
  /** Rang du principe (1 à 5). */
  number: number
  /** Titre court, pour le fil d'Ariane. */
  short: string
  /** Titre du principe, sur sa vue d'explication. */
  title: string
  /** Modale d'introduction de la partie : son titre et sa consigne, puis une précision. */
  drill: { title: string; instruction: string; detail: string }
  /** Notes de la partie, tirées à chaque nouvelle partie. */
  notes: (random: Random, tuning?: Tuning) => readonly DrillNote[]
}

const at = (tuning: Tuning, stringIndex: number, fret: number): PlacedNote => ({
  stringIndex,
  fret,
  pc: pitchClassAt(tuning, stringIndex, fret),
})

const STRINGS = [0, 1, 2, 3, 4, 5] as const

/**
 * `count` éléments tirés au hasard parmi `pool`, sans jamais deux fois de suite
 * la même note (classe de hauteur), en enchaînant sur `previous`.
 */
export function drawSequence<T>(
  pool: readonly T[],
  count: number,
  random: Random,
  pcOf: (item: T) => PitchClass,
  previous: PitchClass | null = null,
): T[] {
  const drawn: T[] = []
  let last = previous
  for (let i = 0; i < count; i++) {
    const fresh = pool.filter((item) => pcOf(item) !== last)
    const from = fresh.length > 0 ? fresh : pool
    const item = from[Math.floor(random() * from.length) % from.length]
    drawn.push(item)
    last = pcOf(item)
  }
  return drawn
}

/** Écart en demi-tons, en toutes lettres et signé (« +½ ton », « −1 ton »). */
export function intervalCue(semitones: number): string {
  const sign = semitones > 0 ? '+' : '−'
  const tones = Math.abs(semitones) / 2
  const size = tones === 0.5 ? '½ ton' : `${tones} ton${tones > 1 ? 's' : ''}`
  return `${sign}${size}`
}

/* — 1. Cordes à vide — */

/** Les six cordes à vide, du Mi grave au Mi aigu. */
export const openStrings = (tuning: Tuning = STANDARD_TUNING): PlacedNote[] =>
  STRINGS.map((stringIndex) => at(tuning, stringIndex, 0))

/** Partie 1 : les six cordes à vide dans l'ordre, du grave à l'aigu, puis dix au hasard. */
function openStringsDrill(random: Random, tuning: Tuning = STANDARD_TUNING): DrillNote[] {
  const open = openStrings(tuning)
  const ordered = open.map((note) => ({ ...note, cue: 'Corde à vide' }))
  const shuffled = drawSequence(open, 10, random, (note) => note.pc, open[5].pc)
  return [...ordered, ...shuffled.map((note) => ({ ...note, cue: 'Corde à vide' }))]
}

/* — 2. Intervalles — */

/** Formule de la gamme majeure, en demi-tons : ton, ton, demi-ton, ton, ton, ton, demi-ton. */
export const MAJOR_FORMULA = [2, 2, 1, 2, 2, 2, 1] as const

/** Notes naturelles d'une corde, de la case `from` à la case `to` (à vide comprise si `from` vaut 0). */
export function naturalLadder(
  stringIndex: number,
  from = 0,
  to = 12,
  tuning: Tuning = STANDARD_TUNING,
): PlacedNote[] {
  const notes: PlacedNote[] = []
  for (let fret = from; fret <= to; fret++) {
    const note = at(tuning, stringIndex, fret)
    if (!isSharp(note.pc)) notes.push(note)
  }
  return notes
}

/**
 * Partie 2, sur la corde de Mi grave : du Mi à vide au Mi de la case 12, puis
 * retour. Chaque note se déduit de la précédente, montrée en filigrane, et de
 * l'écart qui les sépare (un ton, ou un demi-ton).
 */
function intervalsDrill(_random: Random, tuning: Tuning = STANDARD_TUNING): DrillNote[] {
  const ladder = naturalLadder(0, 0, 12, tuning)
  const up = ladder.slice(1).map((note, i) => ({
    ...note,
    anchor: ladder[i],
    cue: intervalCue(note.fret - ladder[i].fret),
  }))
  const down = ladder
    .slice(0, -1)
    .reverse()
    .map((note, i) => {
      const anchor = ladder[ladder.length - 1 - i]
      return { ...note, anchor, cue: intervalCue(note.fret - anchor.fret) }
    })
  return [{ ...ladder[0], cue: 'Point de départ' }, ...up, ...down]
}

/* — 3. Octaves — */

/**
 * Octave d'une note, deux cordes plus haut : deux cases plus loin depuis les
 * cordes de Mi grave et de La, trois depuis celles de Ré et de Sol (le Si
 * décale les cordes aiguës d'une case).
 */
export function octaveAbove(note: FretPosition, tuning: Tuning = STANDARD_TUNING): PlacedNote {
  const target = note.stringIndex + 2
  const gap = tuning.strings[target].midi - tuning.strings[note.stringIndex].midi
  return at(tuning, target, note.fret + 12 - gap)
}

/** Fondamentales de la partie 3 : notes naturelles des cordes de Mi grave et de La, cases 0 à 10. */
export const octaveRoots = (tuning: Tuning = STANDARD_TUNING): PlacedNote[] =>
  [0, 1].flatMap((stringIndex) => naturalLadder(stringIndex, 0, 10, tuning))

/**
 * Partie 3, sur les quatre cordes graves : huit fondamentales tirées sur la
 * corde de Mi ou de La, chacune suivie aussitôt de son octave.
 */
function octavesDrill(random: Random, tuning: Tuning = STANDARD_TUNING): DrillNote[] {
  const roots = drawSequence(octaveRoots(tuning), 8, random, (note) => note.pc)
  return roots.flatMap((root) => [
    { ...root, cue: 'Fondamentale' },
    { ...octaveAbove(root, tuning), anchor: root, cue: 'Octave' },
  ])
}

/* — 4. 5e case — */

/**
 * Jumelle d'une corde à vide : la même note sur la corde du dessous (la plus
 * grave), à la 5e case, ou à la 4e pour le Si, à une tierce majeure du Sol.
 */
export function twinOf(stringIndex: number, tuning: Tuning = STANDARD_TUNING): PlacedNote {
  const below = stringIndex - 1
  const gap = tuning.strings[stringIndex].midi - tuning.strings[below].midi
  return at(tuning, below, gap)
}

/**
 * Partie 4 : chaque corde à vide, du La au Mi aigu, puis sa jumelle à la 5e
 * case de la corde du dessous (4e pour le Si) ; un premier tour dans l'ordre,
 * un second au hasard.
 */
function fifthFretDrill(random: Random, tuning: Tuning = STANDARD_TUNING): DrillNote[] {
  const upper = [1, 2, 3, 4, 5]
  const pairs = (stringIndex: number): DrillNote[] => {
    const open = at(tuning, stringIndex, 0)
    const twin = twinOf(stringIndex, tuning)
    return [
      { ...open, cue: 'Corde à vide' },
      { ...twin, anchor: open, cue: `${twin.fret}e case, corde du dessous` },
    ]
  }
  const second = drawSequence(upper, upper.length, random, (s) => pitchClassAt(tuning, s, 0), 4)
  return [...upper.flatMap(pairs), ...second.flatMap(pairs)]
}

/* — 5. Repères — */

/** Cases à repère du manche : 3, 5, 7, 9, et le double point de la 12. */
export const MARKER_FRETS = [3, 5, 7, 9, 12] as const

/** Notes naturelles des cases à repère, toutes cordes. */
export const markerNaturals = (tuning: Tuning = STANDARD_TUNING): PlacedNote[] =>
  MARKER_FRETS.flatMap((fret) =>
    STRINGS.map((stringIndex) => at(tuning, stringIndex, fret)),
  ).filter((note) => !isSharp(note.pc))

/** Partie 5 : la 5e case du grave à l'aigu, puis quatorze notes naturelles des repères au hasard. */
function markersDrill(random: Random, tuning: Tuning = STANDARD_TUNING): DrillNote[] {
  const fifth = STRINGS.map((stringIndex) => ({ ...at(tuning, stringIndex, 5), cue: '5e case' }))
  const rest = drawSequence(markerNaturals(tuning), 14, random, (note) => note.pc, fifth[5].pc)
  return [...fifth, ...rest.map((note) => ({ ...note, cue: `Repère de la case ${note.fret}` }))]
}

/** Les cinq principes du parcours, dans l'ordre. */
export const LESSONS: readonly Lesson[] = [
  {
    id: 'open-strings',
    number: 1,
    short: 'Cordes à vide',
    title: 'Les six cordes à vide',
    drill: {
      title: 'Cordes à vide',
      instruction: 'Fais une partie uniquement avec les notes à vide.',
      detail:
        'Le point se pose à gauche du sillet, sur la corde jouée à vide : nomme sa note. Les six d’abord dans l’ordre, du grave à l’aigu, puis au hasard.',
    },
    notes: openStringsDrill,
  },
  {
    id: 'intervals',
    number: 2,
    short: 'Intervalles',
    title: 'Tons et demi-tons',
    drill: {
      title: 'Intervalles',
      instruction: 'Déduis la note suivante à partir de la formule des intervalles donnée.',
      detail:
        'Corde de Mi grave uniquement. Pars du Mi à vide : chaque note est à un ton ou à un demi-ton de la précédente, rappelée en filigrane. On monte jusqu’à la case 12, puis on redescend.',
    },
    notes: intervalsDrill,
  },
  {
    id: 'octaves',
    number: 3,
    short: 'Octaves',
    title: 'Les octaves, d’une corde à l’autre',
    drill: {
      title: 'Octaves',
      instruction: 'Tape les notes avec leurs octaves respectives.',
      detail:
        'Quatre cordes graves seulement. La fondamentale tombe sur la corde de Mi ou de La ; son octave suit aussitôt, deux cordes plus haut et deux cases plus loin. Même note : tape-la deux fois.',
    },
    notes: octavesDrill,
  },
  {
    id: 'fifth-fret',
    number: 4,
    short: '5e case',
    title: 'La 5e case, clé de l’accordage',
    drill: {
      title: '5e case',
      instruction: 'Cordes à vide, 5e ou quarte, c’est parti !',
      detail:
        'Chaque corde à vide paraît d’abord ; vient ensuite sa jumelle, à la 5e case de la corde du dessous (la 4e pour le Si). Même note : tape-la deux fois.',
    },
    notes: fifthFretDrill,
  },
  {
    id: 'markers',
    number: 5,
    short: 'Repères',
    title: 'Les repères du manche',
    drill: {
      title: 'Repères',
      instruction: 'Tape les notes naturelles présentes uniquement sur les marqueurs du manche.',
      detail:
        'Cases 3, 5, 7, 9 et 12, toutes cordes : la 5e case d’abord, du grave à l’aigu, puis les repères au hasard.',
    },
    notes: markersDrill,
  },
]

/**
 * Étapes du parcours : pour chaque principe, sa vue d'explication puis sa
 * partie ; la dernière étape, `BASICS_END`, félicite le joueur.
 */
export type BasicsStep =
  { kind: 'theory'; lesson: Lesson } | { kind: 'drill'; lesson: Lesson } | { kind: 'end' }

/** Index de l'étape finale (les félicitations). */
export const BASICS_END = LESSONS.length * 2

/** L'étape d'index `index` (0 : explication du premier principe). */
export function basicsStep(index: number): BasicsStep {
  if (index >= BASICS_END) return { kind: 'end' }
  const lesson = LESSONS[Math.max(0, Math.floor(index / 2))]
  return index % 2 === 0 ? { kind: 'theory', lesson } : { kind: 'drill', lesson }
}

/** Libellé d'une étape (« 2-1 », « 2-2 », « Fin »), à la façon du programme du parcours. */
export function stepCode(index: number): string {
  if (index >= BASICS_END) return 'Fin'
  return `${Math.floor(index / 2) + 1}-${(index % 2) + 1}`
}
