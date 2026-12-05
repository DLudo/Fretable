import { midiAt, pitchClassAt, type Tuning } from './tuning'
import { toPitchClass, type PitchClass } from './notes'

/*
 * Fil harmonique des parties classiques. La partie suit une grille d'accords
 * qui module régulièrement : chaque accord dure quelques notes, chaque
 * tonalité deux accords, puis la grille glisse vers une tonalité voisine,
 * choisie parmi celles qui font entendre les notes les moins demandées. La
 * hauteur de chaque note se choisit dans l'accord en cours (ou ses tensions),
 * par mouvement mélodique raisonnable ; la case reste celle que le niveau
 * propose, pondérée pour couvrir le manche.
 *
 * Deux motifs sont tenus à l'écart : la gamme (deux pas conjoints de suite dans
 * le même sens) et la triade (trois notes de suite formant un accord parfait),
 * chasse gardée du combo.
 */

export type Mode = 'major' | 'minor'
export type ChordQuality = 'maj7' | 'm7' | '7' | 'm7b5'

export interface Key {
  tonic: PitchClass
  mode: Mode
}

export interface Chord {
  root: PitchClass
  quality: ChordQuality
  /** Fondamentale, tierce, quinte, septième. */
  tones: readonly PitchClass[]
  /** Tensions qui sonnent sur l'accord (neuvième, onzième ou treizième). */
  tensions: readonly PitchClass[]
}

export const HARMONY_RULES = {
  /** Notes par accord (bornes incluses). */
  notesPerChord: { min: 3, max: 4 },
  /** Accords par tonalité avant de moduler. */
  chordsPerKey: 2,
  /** Cases demandées récemment (rang), moins probables. */
  recentPositions: 8,
  /** Accentue les préférences : au-delà de 1, le tirage suit davantage le meilleur choix. */
  sharpness: 1.6,
} as const

const QUALITY_INTERVALS: Record<ChordQuality, readonly number[]> = {
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  '7': [0, 4, 7, 10],
  m7b5: [0, 3, 6, 10],
}

const QUALITY_TENSIONS: Record<ChordQuality, readonly number[]> = {
  maj7: [2, 9],
  m7: [2, 5],
  '7': [2, 9],
  m7b5: [5],
}

const SCALES: Record<Mode, readonly number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
}

type Step = readonly [offset: number, quality: ChordQuality]

/** Grilles par mode, en demi-tons depuis la tonique. */
const PROGRESSIONS: Record<Mode, readonly (readonly Step[])[]> = {
  major: [
    [
      [0, 'maj7'],
      [9, 'm7'],
      [5, 'maj7'],
      [7, '7'],
    ],
    [
      [2, 'm7'],
      [7, '7'],
      [0, 'maj7'],
      [9, 'm7'],
    ],
    [
      [0, 'maj7'],
      [4, 'm7'],
      [9, 'm7'],
      [5, 'maj7'],
    ],
    [
      [5, 'maj7'],
      [7, '7'],
      [4, 'm7'],
      [9, 'm7'],
    ],
  ],
  minor: [
    [
      [0, 'm7'],
      [8, 'maj7'],
      [3, 'maj7'],
      [10, '7'],
    ],
    [
      [0, 'm7'],
      [5, 'm7'],
      [10, '7'],
      [3, 'maj7'],
    ],
    [
      [0, 'm7'],
      [8, 'maj7'],
      [5, 'm7'],
      [7, '7'],
    ],
    [
      [2, 'm7b5'],
      [7, '7'],
      [0, 'm7'],
      [8, 'maj7'],
    ],
  ],
}

/**
 * Tonalités voisines : quinte, quarte, relatif, homonyme, médiantes
 * chromatiques, marche d'un ton. Poids de base : les voisines proches d'abord.
 */
function neighbours(key: Key): Array<{ key: Key; weight: number }> {
  const at = (shift: number, mode: Mode = key.mode) => ({
    tonic: toPitchClass(key.tonic + shift),
    mode,
  })
  const other: Mode = key.mode === 'major' ? 'minor' : 'major'
  const relative = key.mode === 'major' ? at(9, 'minor') : at(3, 'major')
  return [
    { key: at(7), weight: 1 },
    { key: at(5), weight: 1 },
    { key: relative, weight: 0.8 },
    { key: at(0, other), weight: 0.6 },
    { key: at(3), weight: 0.35 },
    { key: at(-3), weight: 0.35 },
    { key: at(4), weight: 0.25 },
    { key: at(2), weight: 0.4 },
    { key: at(-2), weight: 0.3 },
  ]
}

export function chordOf(root: PitchClass, quality: ChordQuality): Chord {
  return {
    root,
    quality,
    tones: QUALITY_INTERVALS[quality].map((i) => toPitchClass(root + i)),
    tensions: QUALITY_TENSIONS[quality].map((i) => toPitchClass(root + i)),
  }
}

export function scaleOf(key: Key): PitchClass[] {
  return SCALES[key.mode].map((i) => toPitchClass(key.tonic + i))
}

/** Triade (majeure ou mineure) contenue dans l'accord, pour y caler celle du combo. */
export function triadOfChord(
  chord: Chord,
): { root: PitchClass; quality: 'major' | 'minor' } | null {
  if (chord.quality === 'm7b5') return null
  return { root: chord.root, quality: chord.quality === 'm7' ? 'minor' : 'major' }
}

export interface HarmonyState {
  key: Key
  progression: readonly Step[]
  /** Rang de l'accord en cours dans la grille. */
  step: number
  chord: Chord
  notesLeft: number
  chordsLeft: number
  /** Dernières hauteurs demandées (MIDI), de la plus ancienne à la plus récente. */
  history: readonly number[]
  /** Fois où chaque classe de hauteur a été demandée dans la partie. */
  seen: readonly number[]
  /** Dernières cases demandées (`corde:case`), de la plus ancienne à la plus récente. */
  recent: readonly string[]
}

type Random = () => number

const pickIndex = (weights: readonly number[], random: Random): number => {
  const total = weights.reduce((sum, w) => sum + w, 0)
  if (!(total > 0)) return Math.floor(random() * weights.length) % weights.length
  let roll = random() * total
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i]
    if (roll < 0) return i
  }
  return weights.length - 1
}

const chordLength = (random: Random) => {
  const { min, max } = HARMONY_RULES.notesPerChord
  return min + Math.floor(random() * (max - min + 1))
}

function enterKey(
  key: Key,
  random: Random,
  base: Omit<HarmonyState, 'key' | 'progression' | 'step' | 'chord' | 'notesLeft' | 'chordsLeft'>,
): HarmonyState {
  const choices = PROGRESSIONS[key.mode]
  const progression = choices[Math.floor(random() * choices.length) % choices.length]
  // Chaque tonalité ne fait entendre que deux accords : on entre dans la grille à son début ou à sa moitié.
  const step = random() < 0.5 ? 0 : 2
  const [offset, quality] = progression[step]
  return {
    ...base,
    key,
    progression,
    step,
    chord: chordOf(toPitchClass(key.tonic + offset), quality),
    notesLeft: chordLength(random),
    chordsLeft: HARMONY_RULES.chordsPerKey,
  }
}

/** Fil harmonique d'une nouvelle partie, dans une tonalité tirée au sort. */
export function createHarmony(random: Random): HarmonyState {
  const key: Key = {
    tonic: toPitchClass(Math.floor(random() * 12)),
    mode: random() < 0.5 ? 'minor' : 'major',
  }
  return enterKey(key, random, { history: [], seen: Array(12).fill(0), recent: [] })
}

/** Accord suivant, ou modulation vers la voisine qui fait entendre les notes les moins demandées. */
function advance(state: HarmonyState, random: Random): HarmonyState {
  if (state.notesLeft > 1) return { ...state, notesLeft: state.notesLeft - 1 }
  if (state.chordsLeft > 1) {
    const step = (state.step + 1) % state.progression.length
    const [offset, quality] = state.progression[step]
    return {
      ...state,
      step,
      chord: chordOf(toPitchClass(state.key.tonic + offset), quality),
      notesLeft: chordLength(random),
      chordsLeft: state.chordsLeft - 1,
    }
  }
  const options = neighbours(state.key)
  const current = new Set(scaleOf(state.key))
  const weights = options.map(({ key, weight }) => {
    const scale = scaleOf(key)
    // Notes peu entendues d'abord ; notes communes ensuite, pour une modulation qui coule.
    const fresh = scale.reduce((sum: number, pc) => sum + 1 / (1 + state.seen[pc]), 0)
    const common = scale.filter((pc) => current.has(pc)).length / scale.length
    return weight * fresh ** 2 * common ** 2
  })
  const next = options[pickIndex(weights, random)].key
  return enterKey(next, random, { history: state.history, seen: state.seen, recent: state.recent })
}

/** Poids harmonique d'une classe de hauteur sur l'accord en cours. */
function harmonicWeight(pc: PitchClass, chord: Chord, key: Key): number {
  const role = chord.tones.indexOf(pc)
  if (role >= 0) return [0.8, 1, 0.7, 0.9][role]
  if (chord.tensions.includes(pc)) return 0.45
  if (scaleOf(key).includes(pc)) return 0.08
  return 0.004
}

/** Poids mélodique d'un saut de `interval` demi-tons après `previous` (saut précédent). */
function melodicWeight(interval: number, previous: number | null): number {
  const size = Math.abs(interval)
  let weight =
    size === 0
      ? 0.001
      : size <= 2
        ? 0.55
        : size <= 5
          ? 1
          : size === 6
            ? 0.35
            : size === 7
              ? 0.85
              : size <= 9
                ? 0.5
                : size <= 12
                  ? 0.2
                  : size <= 16
                    ? 0.05
                    : 0.01
  if (previous !== null && previous !== 0) {
    const sameDirection = Math.sign(previous) === Math.sign(interval)
    // Gamme : deux pas conjoints de suite, dans le même sens.
    if (size <= 2 && Math.abs(previous) <= 2 && sameDirection) weight *= 0.04
    // Après un grand saut, la mélodie revient plutôt sur ses pas.
    if (Math.abs(previous) >= 8) weight *= sameDirection ? 0.4 : 1.5
  }
  return weight
}

const TRIADS = [
  [0, 4, 7],
  [0, 3, 7],
] as const

/** Trois classes de hauteur formant une triade majeure ou mineure, dans n'importe quel ordre. */
export function formsTriad(a: PitchClass, b: PitchClass, c: PitchClass): boolean {
  const set = new Set([a, b, c])
  if (set.size < 3) return false
  for (const root of set) {
    for (const shape of TRIADS) {
      if (shape.every((i) => set.has(toPitchClass(root + i)))) return true
    }
  }
  return false
}

/** Deux pas conjoints de suite dans le même sens : un morceau de gamme. */
export function isScaleRun(a: number, b: number, c: number): boolean {
  const first = b - a
  const second = c - b
  return (
    Math.abs(first) >= 1 &&
    Math.abs(first) <= 2 &&
    Math.abs(second) >= 1 &&
    Math.abs(second) <= 2 &&
    Math.sign(first) === Math.sign(second)
  )
}

export interface PositionPool {
  positions: readonly { stringIndex: number; fret: number }[]
  /** Poids de chaque case (cases fragiles d'un héros, par exemple) ; 1 par défaut. */
  weights?: readonly number[]
}

/**
 * Prochaine case du fil harmonique, parmi celles du niveau : jamais la même
 * note que la précédente, de préférence dans l'accord, à distance mélodique
 * raisonnable, hors gamme et hors triade, et sur une case peu demandée.
 * `previous` : dernière note demandée (triade et parcours compris), pour
 * enchaîner sur elle.
 */
export function nextHarmonicPosition(
  state: HarmonyState,
  pool: PositionPool,
  tuning: Tuning,
  random: Random,
  previous?: { stringIndex: number; fret: number } | null,
): {
  position: { stringIndex: number; fret: number }
  pc: PitchClass
  /** Accord sur lequel la note a été choisie. */
  chord: Chord
  state: HarmonyState
} {
  let history = state.history
  if (previous) {
    const midi = midiAt(tuning, previous.stringIndex, previous.fret)
    if (history[history.length - 1] !== midi) history = [...history, midi].slice(-3)
  }
  const last = history.length > 0 ? history[history.length - 1] : null
  const beforeLast = history.length > 1 ? history[history.length - 2] : null
  const lastPc = last === null ? null : toPitchClass(last)
  const beforeLastPc = beforeLast === null ? null : toPitchClass(beforeLast)
  const lastInterval = last !== null && beforeLast !== null ? last - beforeLast : null
  const recent = new Map(state.recent.map((key, rank) => [key, rank]))

  const candidates = pool.positions.map((position, i) => {
    const midi = midiAt(tuning, position.stringIndex, position.fret)
    const pc = pitchClassAt(tuning, position.stringIndex, position.fret)
    if (pc === lastPc) return { position, midi, pc, weight: 0 }
    let weight = (pool.weights?.[i] ?? 1) * harmonicWeight(pc, state.chord, state.key)
    if (last !== null) weight *= melodicWeight(midi - last, lastInterval)
    if (beforeLast !== null && last !== null) {
      if (isScaleRun(beforeLast, last, midi)) weight *= 0.05
      if (lastPc !== null && beforeLastPc !== null && formsTriad(beforeLastPc, lastPc, pc))
        weight *= 0.01
      if (pc === beforeLastPc) weight *= 0.5
    }
    // Couverture : une case demandée il y a peu revient moins vite.
    const rank = recent.get(`${position.stringIndex}:${position.fret}`)
    if (rank !== undefined)
      weight *= 0.15 + (0.6 * (state.recent.length - 1 - rank)) / HARMONY_RULES.recentPositions
    return { position, midi, pc, weight: weight ** HARMONY_RULES.sharpness }
  })
  // Aucune case permise (niveau minuscule) : on retombe sur le hasard, sans répéter la note.
  const usable = candidates.some((c) => c.weight > 0)
    ? candidates
    : candidates.map((c) => ({ ...c, weight: c.pc === lastPc && candidates.length > 1 ? 0 : 1 }))
  const chosen =
    usable[
      pickIndex(
        usable.map((c) => c.weight),
        random,
      )
    ]
  const seen = state.seen.slice()
  seen[chosen.pc] += 1
  const next = advance(
    {
      ...state,
      history: [...history, chosen.midi].slice(-3),
      seen,
      recent: [...state.recent, `${chosen.position.stringIndex}:${chosen.position.fret}`].slice(
        -HARMONY_RULES.recentPositions,
      ),
    },
    random,
  )
  return { position: chosen.position, pc: chosen.pc, chord: state.chord, state: next }
}
