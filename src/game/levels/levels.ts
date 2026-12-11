import {
  COIN_RULES,
  GAME_FEEL,
  MODIFIER_RULES,
  NOTATION,
  RATING_RULES,
  type RatingRules,
} from '@/game/config'
import { isSharp, noteName, type PitchClass } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING, type Tuning } from '@/game/music/tuning'

/**
 * Level design : chaque niveau est une donnée pure, rangé dans un monde (voir
 * `WORLD`), lui-même découpé en étapes.
 */
export interface LevelConfig {
  id: string
  /** Numéro du niveau dans son monde (les six cordes de la première étape partagent le 1). */
  number: number
  title: string
  /** Nombre de notes à trouver pour valider le niveau. */
  targetCount: number
  /** Temps imparti, en millisecondes. */
  durationMs: number
  /** Cases jouables (incluses). */
  frets: { min: number; max: number }
  /** Index des cordes jouables (0 = Mi grave). */
  strings: readonly number[]
  /** Réglages de notation propres au niveau (sinon `RATING_RULES`). */
  rating?: Partial<RatingRules>
  /**
   * Gardien (voir `GUARDIAN_RULES`) : un niveau plus rapide, dont le combo
   * peut s'enflammer comme celui du boss, et dont la première victoire paie une prime.
   */
  guardian?: boolean
  /** Ressorts propres au niveau (voir `MODIFIER_RULES`). */
  modifiers?: LevelModifiers
  /**
   * Notes naturelles seulement (paliers 1 et 2) : aucune case altérée n'est
   * demandée, ni note ordinaire, ni triade, ni parcours de gamme, ni note du boss.
   */
  naturalsOnly?: boolean
  /**
   * Initiation : le nom de la note à trouver s'inscrit faiblement sur le
   * manche, puis s'estompe case après case à mesure des réussites (voir
   * `@/game/initiation/hints`).
   */
  nameHints?: boolean
  /**
   * Notes privilégiées (Custom practice) : seules ces classes de hauteur sont
   * demandées, coup de pouce et octave du tuner compris. Absent : toutes.
   */
  notes?: readonly PitchClass[]
  /** Ni triade ni parcours de gamme (Custom practice, à la demande ou avec des notes privilégiées). */
  noTriads?: boolean
}

/**
 * La case peut-elle être demandée sur ce niveau ? Toutes le peuvent, sauf les
 * dièses d'un niveau à notes naturelles (voir `LevelConfig.naturalsOnly`) et,
 * s'il en privilégie, les notes qui n'en sont pas (`LevelConfig.notes`).
 */
export function allowsPosition(
  level: Pick<LevelConfig, 'naturalsOnly' | 'notes'>,
  stringIndex: number,
  fret: number,
  tuning: Tuning = STANDARD_TUNING,
): boolean {
  const pc = pitchClassAt(tuning, stringIndex, fret)
  if (level.naturalsOnly && isSharp(pc)) return false
  return !level.notes || level.notes.includes(pc)
}

/** Plage de cases jouables. */
export interface FretRange {
  min: number
  max: number
}

/** Ressorts d'une partie, qui la distinguent des autres (Neck of madness). */
export interface LevelModifiers {
  /**
   * Notes tirées parmi les cases les plus fragiles du joueur (écran
   * Statistiques), cases jamais jouées comprises : une part du manche
   * (`share`) ou un nombre de cases (`count`).
   */
  focus?: { share: number } | { count: number }
  /**
   * Anneau sur chaque note ordinaire : délai (ms) ; vide, la note est manquée
   * (une erreur). Une partie à anneau n'a pas de compte à rebours : elle se
   * gagne à la dernière note trouvée et se perd à la dernière vie (voir `isUntimed`).
   */
  ringMs?: number
  /** Révision : la partie parcourt ces plages de cases, à parts égales de sa durée. */
  sections?: readonly FretRange[]
  /** Erreurs qui mettent fin à la partie. */
  lives?: number
  /** Pièces du score multipliées. */
  coinMultiplier?: number
  /** Combo plus long (ms), en plus des amplis. */
  comboBonusMs?: number
  /** Parcours de gamme complet (majeur ou mineur naturel, trois notes par corde) au lieu de la pentatonique. */
  fullScale?: boolean
}

/**
 * Notes à trouver pour qu'une partie de `durationMs` se gagne tout juste à
 * `reactionMs` de réaction moyenne, sans erreur. Chaque bonne réponse, sauf la
 * dernière, est suivie de sa révélation (`GAME_FEEL.holdAfterCorrectMs`), qui
 * court sur le temps de la partie : n notes prennent n × réaction + (n − 1) ×
 * révélation. Le compte est arrondi au plus proche.
 */
export function notesForPace(durationMs: number, reactionMs: number): number {
  const hold = GAME_FEEL.holdAfterCorrectMs
  return Math.max(1, Math.round((durationMs + hold) / (reactionMs + hold)))
}

/** Réaction moyenne la plus lente (ms) qui gagne encore le niveau, sans erreur. */
export function maxAverageReactionMs(
  level: Pick<LevelConfig, 'targetCount' | 'durationMs'>,
): number {
  const hold = GAME_FEEL.holdAfterCorrectMs
  return (level.durationMs - (level.targetCount - 1) * hold) / level.targetCount
}

/** Un niveau du monde et le nombre de parties gagnées qu'il faut pour le maîtriser. */
export interface WorldLevel {
  level: LevelConfig
  games: number
}

/**
 * Forme d'une étape, qui dicte ses cartes : une par corde, une par position,
 * ou une par niveau numéroté (tout le manche).
 */
export type StageKind = 'strings' | 'positions' | 'neck'

export interface Stage {
  id: string
  number: number
  title: string
  kind: StageKind
  levels: readonly WorldLevel[]
}

export interface World {
  id: string
  name: string
  /** Palier du monde dans la progression (`tier` sur `tiers`). */
  tier: number
  tiers: number
  /**
   * Temps de réaction moyen visé (ms) à l'entrée du monde : il règle cordes et
   * positions, quelle que soit leur durée (voir `notesForPace`). Neck of madness
   * accélère ensuite jusqu'à `finalReactionMs`.
   */
  targetReactionMs: number
  /** Allure du dernier gardien (ms) : celle d'entrée du palier suivant. */
  finalReactionMs: number
  stages: readonly Stage[]
  /**
   * Boss final, à affronter une fois toutes les étapes maîtrisées (mode boss).
   * `tempo` règle sa partition : 1 au palier 4, et en proportion de l'allure
   * finale du monde ailleurs (plus lente avant, plus serrée après) (voir `bossRulesFor`).
   */
  boss: { name: string; stage: string; tempo: number }
  /**
   * Monde d'initiation, avant le palier 1 : un prologue le précède (clavier,
   * puis notes naturelles corde par corde), et le nom des notes s'y estompe
   * à mesure des réussites, combat du boss compris.
   */
  initiation?: boolean
}

/**
 * Paliers de la progression, du palier 1 (7 s par note) au palier 8 (0,7 s),
 * précédés de l'initiation (palier 0, 9,5 s). Chacun commence à l'allure où
 * finit le précédent, et porte le nom de son boss, qui devient un héros une
 * fois vaincu (voir `@/game/heroes`) ; celui de l'initiation n'en donne pas.
 */
export const TIERS = 8

interface WorldSpec {
  id: string
  name: string
  tier: number
  /** Allure d'entrée et allure du dernier gardien (ms par note). */
  fromMs: number
  toMs: number
  /** Préfixe des identifiants de niveau (vide au palier 4, pour garder sa progression). */
  prefix: string
  /** Notes naturelles seulement, sur tous les niveaux du monde et pour son boss. */
  naturalsOnly?: boolean
  /** Monde d'initiation (voir `World.initiation`). */
  initiation?: boolean
}

const WORLD_SPECS: readonly WorldSpec[] = [
  // L'initiation, pour qui ne connaît pas encore son manche : notes naturelles,
  // noms qui s'estompent, et une allure qui rejoint celle du palier 1.
  {
    id: 'cognitive-executioner',
    name: 'Cognitive Executioner',
    tier: 0,
    fromMs: 9500,
    toMs: 7000,
    prefix: 't0-',
    naturalsOnly: true,
    initiation: true,
  },
  // Les deux premiers paliers ne demandent aucun dièse : le manche s'apprend d'abord par ses notes naturelles.
  {
    id: 'nail-butcher',
    name: 'Nail Butcher',
    tier: 1,
    fromMs: 7000,
    toMs: 6100,
    prefix: 't1-',
    naturalsOnly: true,
  },
  {
    id: 'aura-crusher',
    name: 'Aura Crusher',
    tier: 2,
    fromMs: 6100,
    toMs: 5300,
    prefix: 't2-',
    naturalsOnly: true,
  },
  {
    id: 'flesh-sacrificer',
    name: 'Flesh Sacrificer',
    tier: 3,
    fromMs: 5300,
    toMs: 4650,
    prefix: 't3-',
  },
  { id: 'hope-smasher', name: 'Hope Smasher', tier: 4, fromMs: 4650, toMs: 3200, prefix: '' },
  {
    id: 'eater-of-sanity',
    name: 'Eater of Sanity',
    tier: 5,
    fromMs: 3200,
    toMs: 2200,
    prefix: 't5-',
  },
  {
    id: 'nightmares-bearer',
    name: 'Nightmares Bearer',
    tier: 6,
    fromMs: 2200,
    toMs: 1500,
    prefix: 't6-',
  },
  {
    id: 'malignant-monstrosity',
    name: 'Malignant Monstrosity',
    tier: 7,
    fromMs: 1500,
    toMs: 1000,
    prefix: 't7-',
  },
  {
    id: 'mentor-of-satan',
    name: 'Mentor of Satan',
    tier: 8,
    fromMs: 1000,
    toMs: 700,
    prefix: 't8-',
  },
]

/** Palier de référence, le 4 : celui dont Neck of madness fixe le profil d'accélération. */
const BASE = WORLD_SPECS.find((spec) => spec.tier === 4)!

const ALL_STRINGS = [0, 1, 2, 3, 4, 5] as const
const ALL_FRETS = { min: 1, max: 12 } as const

/** Nom d'une corde à vide (« Mi grave », « La »… « Mi aigu »). */
function stringName(stringIndex: number): string {
  const name = noteName(pitchClassAt(STANDARD_TUNING, stringIndex, 0), NOTATION)
  if (stringIndex === 0) return `${name} grave`
  if (stringIndex === STANDARD_TUNING.strings.length - 1) return `${name} aigu`
  return name
}

const ORDINALS = ['1re', '2e', '3e']

/** Positions de la deuxième étape : les cases qu'elles couvrent, de la tête vers la caisse. */
const POSITIONS = [
  { min: 1, max: 5 },
  { min: 5, max: 8 },
  { min: 8, max: 12 },
] as const

/** Une partie de Neck of madness : son nom, l'allure visée (réaction moyenne, ms) et ses ressorts. */
interface NeckGame {
  name: string
  reactionMs: number
  guardian?: boolean
  modifiers?: LevelModifiers
}

const { weakShare, blindSpots, lives } = MODIFIER_RULES

/**
 * Neck of madness, partie par partie, aux allures du palier 4. L'allure monte
 * en dents de scie, de celle du palier à celle du suivant, en trois actes de
 * cinq parties : chacun se clôt sur un gardien, le plus rapide de l'acte, et
 * repart sur un répit. Un ressort apparaît d'abord seul, à une allure connue,
 * puis revient combiné. L'acte I travaille la carte du manche, l'acte II la
 * vitesse et les positions, l'acte III la vitesse pure, avant-goût du boss.
 * Les autres paliers reprennent ce profil, ramené à leur propre plage
 * d'allures (voir `paceIn`). `ring` marque les trois gardiens, seules parties
 * qui portent un anneau : chaque note y tient dans le plafond de
 * réaction de la partie (voir `ringFor`), sans compte à rebours.
 */
const NECK_OF_MADNESS: readonly (Omit<NeckGame, 'modifiers'> & {
  ring?: true
  modifiers?: Omit<LevelModifiers, 'ringMs'>
})[] = [
  { name: 'Échauffement', reactionMs: 4650 },
  { name: 'Points faibles', reactionMs: 4650, modifiers: { focus: { share: weakShare } } },
  { name: 'Cadence', reactionMs: 4300 },
  { name: 'Angles morts', reactionMs: 4300, modifiers: { focus: { count: blindSpots } } },
  { name: 'Gardien I', reactionMs: 4000, guardian: true, ring: true, modifiers: { lives } },
  { name: 'Répit', reactionMs: 4300, modifiers: { coinMultiplier: MODIFIER_RULES.coinMultiplier } },
  { name: 'Vitesse', reactionMs: 4000 },
  { name: 'Révision', reactionMs: 3800, modifiers: { sections: POSITIONS } },
  { name: 'Gamme majeure', reactionMs: 3800, modifiers: { fullScale: true } },
  { name: 'Gardien II', reactionMs: 3600, guardian: true, ring: true, modifiers: { lives } },
  { name: 'Répit', reactionMs: 3800, modifiers: { comboBonusMs: MODIFIER_RULES.comboBonusMs } },
  { name: 'Sprint', reactionMs: 3600 },
  { name: 'Révision rapide', reactionMs: 3600, modifiers: { sections: POSITIONS } },
  { name: 'Chaos', reactionMs: 3400, modifiers: { focus: { count: blindSpots } } },
  { name: 'Gardien III', reactionMs: 3200, guardian: true, ring: true, modifiers: { lives } },
]

/**
 * Allure d'un monde (ms) pour une allure du profil du palier 4 : la plage
 * 4,65 → 3,2 s est ramenée, à proportion, sur celle du monde. Arrondie à 10 ms.
 */
function paceIn(spec: WorldSpec, baseMs: number): number {
  const t = (BASE.fromMs - baseMs) / (BASE.fromMs - BASE.toMs)
  return Math.round((spec.fromMs - t * (spec.fromMs - spec.toMs)) / 10) * 10
}

/**
 * Anneau d'une partie (ms) : son plafond de réaction (`maxAverageReactionMs`),
 * arrondi à 10 ms. Sans compte à rebours, ce qui était une moyenne à tenir sur
 * la partie devient la limite de chaque note ; l'anneau se resserre ainsi
 * avec l'allure, partie après partie.
 */
function ringFor(level: Pick<LevelConfig, 'targetCount' | 'durationMs'>): number {
  return Math.round(maxAverageReactionMs(level) / 10) * 10
}

/**
 * Notation d'un niveau hors du palier 4. Au palier 4, l'allure étalon des
 * trois étoiles (`RATING_RULES.referencePaceMs`, 1,5 s) vaut le tiers de
 * l'allure d'entrée ; la suivre dans la même proportion la rendrait
 * inhumaine aux derniers paliers (0,23 s). Elle suit donc la racine de
 * l'allure du niveau : 1,84 s à l'entrée du palier 1, 1,25 s à celle du
 * palier 5, 0,58 s au dernier gardien du palier 8. La part de temps à garder en réserve est celle que
 * laisse cette allure, sans erreur. Le palier 4 garde les réglages communs.
 */
function ratingFor(
  spec: WorldSpec,
  durationMs: number,
  targetCount: number,
  reactionMs: number,
): Partial<RatingRules> | undefined {
  return spec === BASE ? undefined : paceRating(durationMs, targetCount, reactionMs)
}

/**
 * Notation d'une partie calée sur l'allure `reactionMs` (voir `ratingFor`) :
 * l'allure étalon des trois étoiles suit la racine de cette allure, et la part
 * de temps à garder en réserve est celle que laisse l'allure étalon, sans
 * erreur. Sert aussi l'arcade, calée sur l'allure du joueur.
 */
export function paceRating(
  durationMs: number,
  targetCount: number,
  reactionMs: number,
): Pick<RatingRules, 'referencePaceMs' | 'referenceTimeShare'> {
  const hold = GAME_FEEL.holdAfterCorrectMs
  const referencePaceMs = Math.round(
    RATING_RULES.referencePaceMs * Math.sqrt(reactionMs / BASE.fromMs),
  )
  const used = targetCount * referencePaceMs + (targetCount - 1) * hold
  const share = Math.min(RATING_RULES.referenceTimeShare, Math.max(0.05, 1 - used / durationMs))
  return { referencePaceMs, referenceTimeShare: Math.round(share * 100) / 100 }
}

/** Fabrique les niveaux d'un monde. */
function buildWorld(spec: WorldSpec): World {
  const paced = (
    level: Omit<LevelConfig, 'targetCount'>,
    reactionMs = spec.fromMs,
  ): LevelConfig => {
    const targetCount = notesForPace(level.durationMs, reactionMs)
    const rating = ratingFor(spec, level.durationMs, targetCount, reactionMs)
    return {
      ...level,
      targetCount,
      ...(rating ? { rating } : {}),
      ...(spec.naturalsOnly ? { naturalsOnly: true } : {}),
      ...(spec.initiation ? { nameHints: true } : {}),
    }
  }
  const id = (base: string) => `${spec.prefix}${base}`
  return {
    id: spec.id,
    name: spec.name,
    tier: spec.tier,
    tiers: TIERS,
    targetReactionMs: spec.fromMs,
    finalReactionMs: spec.toMs,
    stages: [
      {
        id: id('strings-of-the-swamps'),
        number: 1,
        title: 'Strings of the swamps',
        kind: 'strings',
        // Les notes corde par corde : une partie de 2 minutes pour chacune des six cordes.
        levels: ALL_STRINGS.map((stringIndex) => ({
          games: 1,
          level: paced({
            id: id(`string-${stringIndex}`),
            number: 1,
            title: `Corde de ${stringName(stringIndex)}`,
            durationMs: 120_000,
            frets: ALL_FRETS,
            strings: [stringIndex],
          }),
        })),
      },
      {
        id: id('putrid-boxes'),
        number: 2,
        title: 'Putrid boxes',
        kind: 'positions',
        // Le manche par positions : dix parties de 45 s pour chacune des trois.
        levels: POSITIONS.map((frets, i) => ({
          games: 10,
          level: paced({
            id: id(`position-${i + 1}`),
            number: 2 + i,
            title: `${ORDINALS[i]} position`,
            durationMs: 45_000,
            frets,
            strings: ALL_STRINGS,
          }),
        })),
      },
      {
        id: id('neck-of-madness'),
        number: 3,
        title: 'Neck of madness',
        kind: 'neck',
        // Tout le manche : quinze parties de 2 minutes, de plus en plus rapides.
        levels: NECK_OF_MADNESS.map(
          ({ name, reactionMs: baseMs, guardian, ring, modifiers }, i) => {
            const reactionMs = paceIn(spec, baseMs)
            const level = paced(
              {
                id: id(`neck-${i + 1}`),
                number: 5,
                title: `${name} · ${i + 1}/${NECK_OF_MADNESS.length}`,
                frets: ALL_FRETS,
                strings: ALL_STRINGS,
                ...(guardian ? { guardian } : {}),
                durationMs: NECK_DURATION_MS,
                ...(modifiers ? { modifiers } : {}),
              },
              reactionMs,
            )
            if (!ring) return { games: 1, level }
            // Gardien à anneau : chaque note tient dans le plafond, et ses vies remplacent le chrono.
            const ringed: LevelModifiers = { ...modifiers, ringMs: ringFor(level) }
            return { games: 1, level: { ...level, modifiers: ringed } }
          },
        ),
      },
    ],
    boss: {
      name: spec.name,
      stage: 'Abomination',
      tempo: spec.toMs / BASE.toMs,
    },
    ...(spec.initiation ? { initiation: true } : {}),
  }
}

/** Durée d'une partie de Neck of madness. */
const NECK_DURATION_MS = 120_000

/** Mondes de la progression, de l'initiation au palier 8, dans l'ordre où ils se débloquent. */
export const WORLDS: readonly World[] = WORLD_SPECS.map(buildWorld)

/** Monde de référence, le palier 4 : Hope Smasher. */
export const WORLD: World = WORLDS.find((world) => world.tier === 4)!

/** Monde d'initiation, avant le palier 1 : Cognitive Executioner. */
export const INITIATION: World = WORLDS.find((world) => world.initiation)!

/** Libellé du palier d'un monde (« Palier 4 / 8 », « Initiation »). */
export const tierLabel = (world: World): string =>
  world.initiation ? 'Initiation' : `Palier ${world.tier} / ${world.tiers}`

/** Part des pièces que verse un monde : la moitié pour l'initiation, tout ailleurs. */
export const coinShareOf = (world: World): number =>
  world.initiation ? COIN_RULES.initiationShare : 1

/** Niveaux d'un monde, dans l'ordre où ils se débloquent. */
export const worldLevels = (world: World): readonly WorldLevel[] =>
  world.stages.flatMap((stage) => stage.levels)

/** Niveaux de tous les mondes, dans l'ordre où ils se débloquent. */
export const WORLD_LEVELS: readonly WorldLevel[] = WORLDS.flatMap(worldLevels)

/** Niveaux de partie classique, dans l'ordre des mondes ; l'index sert d'identifiant au moteur. */
export const LEVELS: readonly LevelConfig[] = WORLD_LEVELS.map(({ level }) => level)

/** Premier niveau (index dans `LEVELS`) de chaque monde. */
export const WORLD_OFFSETS: readonly number[] = WORLDS.map((_, i) =>
  WORLDS.slice(0, i).reduce((count, world) => count + worldLevels(world).length, 0),
)

/** Monde d'un niveau (index dans `LEVELS`). */
export function worldOfLevel(levelIndex: number): World {
  return WORLDS[WORLD_OFFSETS.findLastIndex((offset) => offset <= levelIndex)] ?? WORLDS[0]
}

/**
 * Étape d'un niveau (rang dans son monde, à partir de 0) : la page de l'écran
 * du monde qui porte sa carte.
 */
export function stageIndexOf(levelIndex: number): number {
  const world = worldOfLevel(levelIndex)
  let end = WORLD_OFFSETS[WORLDS.indexOf(world)]
  return Math.max(
    0,
    world.stages.findIndex((stage) => (end += stage.levels.length) > levelIndex),
  )
}

export function getLevel(index: number): LevelConfig {
  const level = LEVELS[index]
  if (!level) throw new RangeError(`Niveau inexistant : ${index}`)
  return level
}

export function levelIndexOf(id: string): number {
  const index = LEVELS.findIndex((level) => level.id === id)
  if (index < 0) throw new RangeError(`Niveau inexistant : ${id}`)
  return index
}

/** Terrain du boss d'un monde : tout le manche, à l'allure d'entrée du monde (index dans `LEVELS`). */
export function bossLevelIndex(world: World): number {
  return WORLD_OFFSETS[WORLDS.indexOf(world)] + worldLevels(world).length - NECK_OF_MADNESS.length
}

/** Tout le manche (toutes les cordes, cases 1 à 12), à l'allure du palier 4 : le terrain du boss final. */
export const FULL_NECK_LEVEL: LevelConfig = getLevel(levelIndexOf('neck-1'))
