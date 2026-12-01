import { GAME_FEEL, MODIFIER_RULES, NOTATION, type RatingRules } from '@/game/config'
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
  /**
   * Métronome : une note toutes les `intervalMs`, à trouver en `windowMs` ;
   * manquée sinon. Pas de triade : rien ne rompt la cadence.
   */
  metronome?: { intervalMs: number; windowMs: number }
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
   * Temps de réaction moyen visé (ms) : il règle la difficulté de chaque
   * niveau, quelle que soit sa durée (voir `notesForPace`).
   */
  targetReactionMs: number
  stages: readonly Stage[]
  /** Boss final, à affronter une fois toutes les étapes maîtrisées (mode boss). */
  boss: { name: string; stage: string }
}

const ALL_STRINGS = [0, 1, 2, 3, 4, 5] as const
const ALL_FRETS = { min: 1, max: 12 } as const

/** Monde du palier intermédiaire : 4,65 s de réaction moyenne par note. */
const TARGET_REACTION_MS = 4650

const paced = (
  level: Omit<LevelConfig, 'targetCount'>,
  reactionMs = TARGET_REACTION_MS,
): LevelConfig => ({
  ...level,
  targetCount: notesForPace(level.durationMs, reactionMs),
})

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
  modifiers?: Omit<LevelModifiers, 'metronome'> & { metronome?: true }
}

const { weakShare, blindSpots, ringMs, lives } = MODIFIER_RULES

/**
 * Neck of madness, partie par partie. L'allure monte en dents de scie, de
 * celle du palier à celle du suivant, en trois actes de cinq parties : chacun
 * se clôt sur un gardien, le plus rapide de l'acte, et repart sur un répit.
 * Un ressort apparaît d'abord seul, à une allure connue, puis revient combiné.
 * L'acte I travaille la carte du manche, l'acte II la vitesse et les
 * positions, l'acte III le rythme, avant-goût du boss.
 */
const NECK_OF_MADNESS: readonly NeckGame[] = [
  { name: 'Échauffement', reactionMs: TARGET_REACTION_MS },
  {
    name: 'Points faibles',
    reactionMs: TARGET_REACTION_MS,
    modifiers: { focus: { share: weakShare } },
  },
  { name: 'Cadence', reactionMs: 4300 },
  { name: 'Angles morts', reactionMs: 4300, modifiers: { focus: { count: blindSpots } } },
  { name: 'Gardien I', reactionMs: 4000, guardian: true, modifiers: { lives } },
  { name: 'Répit', reactionMs: 4300, modifiers: { coinMultiplier: MODIFIER_RULES.coinMultiplier } },
  { name: 'Anneau', reactionMs: 4000, modifiers: { ringMs } },
  { name: 'Révision', reactionMs: 3800, modifiers: { sections: POSITIONS } },
  { name: 'Gamme majeure', reactionMs: 3800, modifiers: { fullScale: true } },
  { name: 'Gardien II', reactionMs: 3600, guardian: true, modifiers: { ringMs, lives } },
  { name: 'Répit', reactionMs: 3800, modifiers: { comboBonusMs: MODIFIER_RULES.comboBonusMs } },
  { name: 'Métronome', reactionMs: 3600, modifiers: { metronome: true } },
  { name: 'Révision en anneau', reactionMs: 3600, modifiers: { sections: POSITIONS, ringMs } },
  { name: 'Chaos', reactionMs: 3400, modifiers: { ringMs, focus: { count: blindSpots } } },
  { name: 'Gardien III', reactionMs: 3200, guardian: true, modifiers: { metronome: true, lives } },
]

/** Durée d'une partie de Neck of madness. */
const NECK_DURATION_MS = 120_000

/**
 * Niveau d'une partie de Neck of madness. Au métronome, chaque note a sa
 * mesure : sa fenêtre de réponse, un peu plus large que l'allure visée, puis
 * sa révélation ; la partie compte ses mesures, moins une marge pour les
 * notes manquées.
 */
function neckLevel({ name, reactionMs, guardian, modifiers }: NeckGame, i: number): LevelConfig {
  const base = {
    id: `neck-${i + 1}`,
    number: 5,
    title: `${name} · ${i + 1}/${NECK_OF_MADNESS.length}`,
    frets: ALL_FRETS,
    strings: ALL_STRINGS,
    ...(guardian ? { guardian } : {}),
  }
  const { metronome, ...rest } = modifiers ?? {}
  if (!metronome) {
    return paced(
      { ...base, durationMs: NECK_DURATION_MS, ...(modifiers ? { modifiers: rest } : {}) },
      reactionMs,
    )
  }
  const windowMs = Math.round(reactionMs * MODIFIER_RULES.metronomeWindow)
  const intervalMs = windowMs + GAME_FEEL.holdAfterCorrectMs
  const beats = Math.round(NECK_DURATION_MS / intervalMs)
  return {
    ...base,
    targetCount: beats - MODIFIER_RULES.metronomeSlack,
    durationMs: beats * intervalMs,
    modifiers: { ...rest, metronome: { intervalMs, windowMs } },
  }
}

export const WORLD: World = {
  id: 'nails-butcher',
  name: 'Nails Butcher',
  tier: 4,
  tiers: 8,
  targetReactionMs: TARGET_REACTION_MS,
  stages: [
    {
      id: 'strings-of-the-swamps',
      number: 1,
      title: 'Strings of the swamps',
      kind: 'strings',
      // Les notes corde par corde : une partie de 2 minutes pour chacune des six cordes.
      levels: ALL_STRINGS.map((stringIndex) => ({
        games: 1,
        level: paced({
          id: `string-${stringIndex}`,
          number: 1,
          title: `Corde de ${stringName(stringIndex)}`,
          durationMs: 120_000,
          frets: ALL_FRETS,
          strings: [stringIndex],
        }),
      })),
    },
    {
      id: 'putrid-boxes',
      number: 2,
      title: 'Putrid boxes',
      kind: 'positions',
      // Le manche par positions : dix parties de 45 s pour chacune des trois.
      levels: POSITIONS.map((frets, i) => ({
        games: 10,
        level: paced({
          id: `position-${i + 1}`,
          number: 2 + i,
          title: `${ORDINALS[i]} position`,
          durationMs: 45_000,
          frets,
          strings: ALL_STRINGS,
        }),
      })),
    },
    {
      id: 'neck-of-madness',
      number: 3,
      title: 'Neck of madness',
      kind: 'neck',
      // Tout le manche : quinze parties de 2 minutes, de plus en plus rapides.
      levels: NECK_OF_MADNESS.map((game, i) => ({ games: 1, level: neckLevel(game, i) })),
    },
  ],
  boss: { name: 'Nails Butcher', stage: 'Abomination' },
}

/** Niveaux du monde, dans l'ordre où ils se débloquent. */
export const WORLD_LEVELS: readonly WorldLevel[] = WORLD.stages.flatMap((stage) => stage.levels)

/** Niveaux de partie classique, dans l'ordre du monde ; l'index sert d'identifiant au moteur. */
export const LEVELS: readonly LevelConfig[] = WORLD_LEVELS.map(({ level }) => level)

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

/** Tout le manche (toutes les cordes, cases 1 à 12), à l'allure du palier : le terrain du boss final. */
export const FULL_NECK_LEVEL: LevelConfig = getLevel(levelIndexOf('neck-1'))
