/**
 * Mode Challenges : une fois la campagne finie (le boss du palier 6 vaincu),
 * le joueur n'apprend plus, il joue. Chaque challenge est un boss, sur sa
 * propre musique, avec sa difficulté, sa cadence et sa singularité : terrain
 * resserré, notes tenues en nombre, grands sauts, notes bonus en pluie… Tous
 * sont ouverts d'emblée, dans l'ordre de leur difficulté, comme les morceaux
 * d'un jeu de rythme. Les boss des anciens paliers 7 et 8 y figurent, et
 * rallient toujours leur héros une fois vaincus.
 */

/** Difficulté d'un challenge, du plus abordable au plus redoutable. */
export type ChallengeGrade = 'normal' | 'hard' | 'expert' | 'expert-plus'

/** Libellé et rang de chaque difficulté. */
export const CHALLENGE_GRADES: Readonly<Record<ChallengeGrade, { label: string; rank: number }>> = {
  normal: { label: 'Normal', rank: 0 },
  hard: { label: 'Difficile', rank: 1 },
  expert: { label: 'Expert', rank: 2 },
  'expert-plus': { label: 'Expert+', rank: 3 },
}

/** Intensité maximale d'un challenge (voir `Challenge.level`). */
export const MAX_CHALLENGE_LEVEL = 10

/** Style de la musique d'un challenge, qui en dicte le groove (voir `@/audio/music`). */
export type MusicStyle =
  'doom' | 'gallop' | 'groove' | 'thrash' | 'dbeat' | 'industrial' | 'djent' | 'black' | 'death'

/** Libellé de chaque style. */
export const MUSIC_STYLES: Readonly<Record<MusicStyle, string>> = {
  doom: 'Doom',
  gallop: 'Heavy galopant',
  groove: 'Groove metal',
  thrash: 'Thrash',
  dbeat: 'D-beat',
  industrial: 'Indus',
  djent: 'Djent',
  black: 'Black metal',
  death: 'Death metal',
}

/**
 * Musique d'un challenge, synthétisée en direct (voir `@/audio/music`) : son
 * tempo règle la cadence des notes, qui tombent toujours sur un temps.
 */
export interface ChallengeSong {
  /** Titre du morceau. */
  title: string
  style: MusicStyle
  /** Tempo (noires par minute), en 4/4. */
  bpm: number
  /** Tonique, en MIDI, dans la tessiture d'une guitare accordée grave (Mi grave = 40). */
  rootMidi: number
  /** Enchaînement des accords, mesure après mesure, en demi-tons au-dessus de la tonique ; il boucle. */
  progression: readonly number[]
}

/** Terrain d'un challenge : les cordes et les cases où tombent ses notes. */
export interface ChallengeTerrain {
  /** Index des cordes jouables (0 = Mi grave). */
  strings: readonly number[]
  /** Cases jouables (incluses). */
  frets: { min: number; max: number }
  /** Notes naturelles seulement. */
  naturalsOnly?: boolean
}

/** Singularités d'un challenge : ce qui change des réglages du boss (`BOSS_RULES`). */
export interface ChallengeTwists {
  /** Part des notes naturelles qui se tiennent (`BOSS_RULES.hold.chance` sinon). */
  holdChance?: number
  /** Durée d'une note tenue, en temps (deux notes de la cadence sinon). */
  holdBeats?: number
  /** Chance d'une note bonus (`BOSS_RULES.bonus.chance` sinon). */
  bonusChance?: number
  /** Écart maximal, en cases, entre deux notes successives (`BOSS_RULES.reachFrets` sinon). */
  reachFrets?: number
}

export type ChallengeId =
  | 'carrion-rider'
  | 'sludge-leviathan'
  | 'malignant-monstrosity'
  | 'shrieking-widow'
  | 'hymn-strangler'
  | 'rust-hierophant'
  | 'spine-twister'
  | 'mentor-of-satan'
  | 'abyss-sovereign'

export interface Challenge {
  id: ChallengeId
  name: string
  /** Surnom, en quelques mots. */
  epithet: string
  /** Ce qui attend le joueur, en une ou deux phrases. */
  description: string
  grade: ChallengeGrade
  /** Intensité, de 1 à `MAX_CHALLENGE_LEVEL` : elle départage les challenges d'une même difficulté. */
  level: number
  song: ChallengeSong
  /** Écart entre deux notes du boss, en temps de la musique. */
  beatsPerNote: number
  /** Durée visée d'un combat sans faute (s) : la vie du boss en découle (voir `challengeBossLife`). */
  flawlessSeconds: number
  terrain: ChallengeTerrain
  twists: ChallengeTwists
  /** Palier du héros que ce boss rallie, vaincu (les boss des anciens paliers 7 et 8). */
  heroTier?: number
}

const ALL_STRINGS = [0, 1, 2, 3, 4, 5] as const
const ALL_FRETS = { min: 1, max: 12 } as const
const FULL_NECK: ChallengeTerrain = { strings: ALL_STRINGS, frets: ALL_FRETS }

/** Challenges, du plus abordable au plus redoutable. */
export const CHALLENGES: readonly Challenge[] = [
  {
    id: 'carrion-rider',
    name: 'Carrion Rider',
    epithet: 'Le cavalier des charognes',
    description:
      'Il chevauche un heavy galopant, une note par mesure seulement, mais presque chacune est suivie d’une note bonus. Un festin de points pour qui tient la cadence.',
    grade: 'normal',
    level: 3,
    song: {
      title: 'Galop des charognes',
      style: 'gallop',
      bpm: 150,
      rootMidi: 42,
      progression: [0, 8, 10, 0],
    },
    beatsPerNote: 4,
    flawlessSeconds: 60,
    terrain: FULL_NECK,
    twists: { bonusChance: 0.75 },
  },
  {
    id: 'sludge-leviathan',
    name: 'Sludge Leviathan',
    epithet: 'Le colosse de la vase',
    description:
      'Remonté du fond du marais, il ne connaît que les trois cordes graves. Ses notes s’étirent, lourdes comme la boue : tiens-les sans lâcher celles qui suivent.',
    grade: 'normal',
    level: 4,
    song: {
      title: 'Sous la vase',
      style: 'doom',
      bpm: 72,
      rootMidi: 36,
      progression: [0, 0, 3, 1],
    },
    beatsPerNote: 1,
    flawlessSeconds: 60,
    terrain: { strings: [0, 1, 2], frets: ALL_FRETS },
    twists: { holdChance: 0.4, holdBeats: 4 },
  },
  {
    id: 'malignant-monstrosity',
    name: 'Malignant Monstrosity',
    epithet: 'Ancien boss du palier 7',
    description:
      'Une masse informe qui avance au groove, une note par temps, sur tout le manche. Vaincs-la pour rallier son pouvoir : l’anneau de trois secondes.',
    grade: 'hard',
    level: 5,
    song: {
      title: 'Groove malin',
      style: 'groove',
      bpm: 96,
      rootMidi: 40,
      progression: [0, 0, 3, 5],
    },
    beatsPerNote: 1,
    flawlessSeconds: 60,
    terrain: FULL_NECK,
    twists: {},
    heroTier: 7,
  },
  {
    id: 'shrieking-widow',
    name: 'Shrieking Widow',
    epithet: 'La veuve hurlante',
    description:
      'Ses cris ne montent que dans l’aigu : tout se joue entre les cases 7 et 12, sur un thrash effréné, une note tous les deux temps.',
    grade: 'hard',
    level: 6,
    song: {
      title: 'Le cri de la veuve',
      style: 'thrash',
      bpm: 184,
      rootMidi: 40,
      progression: [0, 0, 1, 0, 0, 0, 6, 5],
    },
    beatsPerNote: 2,
    flawlessSeconds: 60,
    terrain: { strings: ALL_STRINGS, frets: { min: 7, max: 12 } },
    twists: {},
  },
  {
    id: 'hymn-strangler',
    name: 'Hymn Strangler',
    epithet: 'L’étrangleur d’hymnes',
    description:
      'Il étouffe ses accords jusqu’au dernier souffle : près d’une note sur deux se tient une mesure entière, pendant que les suivantes déboulent sur un d-beat crasseux.',
    grade: 'expert',
    level: 7,
    song: {
      title: 'Hymne étranglé',
      style: 'dbeat',
      bpm: 160,
      rootMidi: 38,
      progression: [0, 0, 5, 3],
    },
    beatsPerNote: 2,
    flawlessSeconds: 60,
    terrain: FULL_NECK,
    twists: { holdChance: 0.5, holdBeats: 4 },
  },
  {
    id: 'rust-hierophant',
    name: 'Rust Hierophant',
    epithet: 'Le grand prêtre de rouille',
    description:
      'Une liturgie mécanique, sans le moindre dièse. Mais la machine ne ralentit jamais : une note par temps, jamais deux fois de suite sur la même case.',
    grade: 'expert',
    level: 7,
    song: {
      title: 'Liturgie d’acier',
      style: 'industrial',
      bpm: 128,
      rootMidi: 41,
      progression: [0, 0, 0, 1],
    },
    beatsPerNote: 1,
    flawlessSeconds: 60,
    terrain: { ...FULL_NECK, naturalsOnly: true },
    twists: {},
  },
  {
    id: 'spine-twister',
    name: 'Spine Twister',
    epithet: 'Le tordeur d’échines',
    description:
      'Ses notes sautent d’un bout à l’autre du manche, jusqu’à neuf cases d’écart, sur des riffs djent désaxés. L’œil doit voyager aussi vite que les doigts.',
    grade: 'expert',
    level: 8,
    song: {
      title: 'Vertèbres',
      style: 'djent',
      bpm: 112,
      rootMidi: 35,
      progression: [0, 0, 3, 1],
    },
    beatsPerNote: 1,
    flawlessSeconds: 60,
    terrain: FULL_NECK,
    twists: { reachFrets: 9 },
  },
  {
    id: 'mentor-of-satan',
    name: 'Mentor of Satan',
    epithet: 'Ancien boss du palier 8',
    description:
      'Un trémolo glacial, une note par temps, sans répit, sur tout le manche. Vaincs-le pour rallier son pouvoir : l’épreuve ultime.',
    grade: 'expert-plus',
    level: 9,
    song: {
      title: 'Messe noire',
      style: 'black',
      bpm: 137,
      rootMidi: 37,
      progression: [0, 8, 3, 10],
    },
    beatsPerNote: 1,
    flawlessSeconds: 60,
    terrain: FULL_NECK,
    twists: {},
    heroTier: 8,
  },
  {
    id: 'abyss-sovereign',
    name: 'Abyss Sovereign',
    epithet: 'Le souverain de l’abîme',
    description:
      'Double pédale et blasts déchaînés : la cadence la plus rapide du jeu, et des notes tenues pour corser le tout. Le dernier rempart de Neckslayer.',
    grade: 'expert-plus',
    level: 10,
    song: {
      title: 'Trône de l’abîme',
      style: 'death',
      bpm: 160,
      rootMidi: 38,
      progression: [0, 1, 0, 6],
    },
    beatsPerNote: 1,
    flawlessSeconds: 60,
    terrain: FULL_NECK,
    twists: { holdChance: 0.25 },
  },
]

const BY_ID = new Map(CHALLENGES.map((challenge) => [challenge.id, challenge]))

export const isChallengeId = (value: unknown): value is ChallengeId =>
  BY_ID.has(value as ChallengeId)

export function challengeById(id: ChallengeId): Challenge {
  const challenge = BY_ID.get(id)
  if (!challenge) throw new RangeError(`Challenge inexistant : ${id}`)
  return challenge
}

/** Challenge qui rallie le héros de ce palier, s'il y en a un. */
export const challengeOfHero = (tier: number): Challenge | undefined =>
  CHALLENGES.find((challenge) => challenge.heroTier === tier)
