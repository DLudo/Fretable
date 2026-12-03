import { GAME_FEEL, MODIFIER_RULES, NOTATION, RATING_RULES, type RatingRules } from '@/game/config'
import { noteName } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'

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
  /** Anneau sur chaque note ordinaire : délai (ms) ; vide, la note est manquée (une erreur). */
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
  /** Anneau de ce monde (ms) : délai de chaque note ordinaire sous anneau simple. */
  ringMs: number
  stages: readonly Stage[]
  /**
   * Boss final, à affronter une fois toutes les étapes maîtrisées (mode boss).
   * `tempo` règle sa partition : 1 au palier 4, et en proportion de l'allure
   * finale du monde ailleurs (plus lente avant, plus serrée après) (voir `bossRulesFor`).
   */
  boss: { name: string; stage: string; tempo: number }
}

/**
 * Paliers de la progression, du palier 1 (7 s par note) au palier 8 (0,7 s).
 * Chacun commence à l'allure où finit le précédent, et porte le nom de son
 * boss, qui devient un héros une fois vaincu (voir `@/game/heroes`).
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
}

const WORLD_SPECS: readonly WorldSpec[] = [
  { id: 'nail-butcher', name: 'Nail Butcher', tier: 1, fromMs: 7000, toMs: 6100, prefix: 't1-' },
  { id: 'aura-crusher', name: 'Aura Crusher', tier: 2, fromMs: 6100, toMs: 5300, prefix: 't2-' },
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

/** Anneau serré : délai de chaque note (ms), `tightRing` fois l'allure visée. */
const tightRing = (reactionMs: number) => Math.round(reactionMs * MODIFIER_RULES.tightRing)

/**
 * Neck of madness, partie par partie, aux allures du palier 4. L'allure monte
 * en dents de scie, de celle du palier à celle du suivant, en trois actes de
 * cinq parties : chacun se clôt sur un gardien, le plus rapide de l'acte, et
 * repart sur un répit. Un ressort apparaît d'abord seul, à une allure connue,
 * puis revient combiné. L'acte I travaille la carte du manche, l'acte II la
 * vitesse et les positions, l'acte III les délais serrés, avant-goût du boss.
 * Les autres paliers reprennent ce profil, ramené à leur propre plage
 * d'allures (voir `paceIn`). `ring` marque l'anneau simple du monde ;
 * `tight` l'anneau serré, calculé sur l'allure de la partie.
 */
const NECK_OF_MADNESS: readonly (Omit<NeckGame, 'modifiers'> & {
  ring?: 'ring' | 'tight'
  modifiers?: Omit<LevelModifiers, 'ringMs'>
})[] = [
  { name: 'Échauffement', reactionMs: 4650 },
  { name: 'Points faibles', reactionMs: 4650, modifiers: { focus: { share: weakShare } } },
  { name: 'Cadence', reactionMs: 4300 },
  { name: 'Angles morts', reactionMs: 4300, modifiers: { focus: { count: blindSpots } } },
  { name: 'Gardien I', reactionMs: 4000, guardian: true, modifiers: { lives } },
  { name: 'Répit', reactionMs: 4300, modifiers: { coinMultiplier: MODIFIER_RULES.coinMultiplier } },
  { name: 'Anneau', reactionMs: 4000, ring: 'ring' },
  { name: 'Révision', reactionMs: 3800, modifiers: { sections: POSITIONS } },
  { name: 'Gamme majeure', reactionMs: 3800, modifiers: { fullScale: true } },
  { name: 'Gardien II', reactionMs: 3600, guardian: true, ring: 'ring', modifiers: { lives } },
  { name: 'Répit', reactionMs: 3800, modifiers: { comboBonusMs: MODIFIER_RULES.comboBonusMs } },
  { name: 'Anneau serré', reactionMs: 3600, ring: 'tight' },
  {
    name: 'Révision en anneau',
    reactionMs: 3600,
    ring: 'ring',
    modifiers: { sections: POSITIONS },
  },
  { name: 'Chaos', reactionMs: 3400, ring: 'ring', modifiers: { focus: { count: blindSpots } } },
  { name: 'Gardien III', reactionMs: 3200, guardian: true, ring: 'tight', modifiers: { lives } },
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
 * Anneau simple d'un monde (ms) : `tightRing` fois l'allure de la partie où il
 * apparaît (« Anneau », 4 s au palier 4), soit 5 s au palier 4
 * (`MODIFIER_RULES.ringMs`). L'anneau serré, calculé de même sur des parties
 * plus rapides, reste ainsi toujours plus court. Arrondi à 10 ms.
 */
function ringFor(spec: WorldSpec): number {
  return Math.round(tightRing(paceIn(spec, RING_DEBUT_MS)) / 10) * 10
}

/** Allure de la partie « Anneau » au palier 4 (ms), où l'anneau apparaît. */
const RING_DEBUT_MS = 4000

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
  if (spec === BASE) return undefined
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
  const ringMs = ringFor(spec)
  const paced = (
    level: Omit<LevelConfig, 'targetCount'>,
    reactionMs = spec.fromMs,
  ): LevelConfig => {
    const targetCount = notesForPace(level.durationMs, reactionMs)
    const rating = ratingFor(spec, level.durationMs, targetCount, reactionMs)
    return { ...level, targetCount, ...(rating ? { rating } : {}) }
  }
  const id = (base: string) => `${spec.prefix}${base}`
  return {
    id: spec.id,
    name: spec.name,
    tier: spec.tier,
    tiers: TIERS,
    targetReactionMs: spec.fromMs,
    finalReactionMs: spec.toMs,
    ringMs,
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
            const all: LevelModifiers = {
              ...modifiers,
              ...(ring === 'ring'
                ? { ringMs }
                : ring === 'tight'
                  ? { ringMs: tightRing(reactionMs) }
                  : {}),
            }
            return {
              games: 1,
              level: paced(
                {
                  id: id(`neck-${i + 1}`),
                  number: 5,
                  title: `${name} · ${i + 1}/${NECK_OF_MADNESS.length}`,
                  frets: ALL_FRETS,
                  strings: ALL_STRINGS,
                  ...(guardian ? { guardian } : {}),
                  durationMs: NECK_DURATION_MS,
                  ...(Object.keys(all).length ? { modifiers: all } : {}),
                },
                reactionMs,
              ),
            }
          },
        ),
      },
    ],
    boss: {
      name: spec.name,
      stage: 'Abomination',
      tempo: spec.toMs / BASE.toMs,
    },
  }
}

/** Durée d'une partie de Neck of madness. */
const NECK_DURATION_MS = 120_000

/** Mondes de la progression, du palier 1 au palier 8, dans l'ordre où ils se débloquent. */
export const WORLDS: readonly World[] = WORLD_SPECS.map(buildWorld)

/** Monde de référence, le palier 4 : Hope Smasher. */
export const WORLD: World = WORLDS.find((world) => world.tier === 4)!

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
