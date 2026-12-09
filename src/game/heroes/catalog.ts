import { HERO_RULES } from '@/game/config'

/**
 * Héros : les boss vaincus, un par palier, que le joueur choisit dans
 * l'inventaire (façon Mega Man : battre un boss donne son pouvoir). `none` :
 * aucun héros, le choix par défaut, le seul ouvert avant la première victoire
 * contre un boss.
 */
export type HeroId =
  | 'none'
  | 'nail-butcher'
  | 'aura-crusher'
  | 'flesh-sacrificer'
  | 'hope-smasher'
  | 'eater-of-sanity'
  | 'nightmares-bearer'
  | 'malignant-monstrosity'
  | 'mentor-of-satan'

export interface HeroInfo {
  id: HeroId
  name: string
  /** Palier dont il est le boss ; 0 pour `none`. */
  tier: number
  /** Pouvoir, en quelques mots. */
  power: string
  /** Effet, en une ou deux phrases. */
  effect: string
  /**
   * Effet contre le boss, transposé à son rythme (fantômes, fenêtres de
   * jugement), sans majuscule initiale (il suit « Contre le boss : ») ;
   * `null` : le héros n'y agit pas (voir `BOSS_HEROES`).
   */
  boss: string | null
}

const percent = (factor: number) => `+${Math.round((factor - 1) * 100)} %`
const seconds = (ms: number) => `${Math.round(ms / 100) / 10}`.replace('.', ',')

const {
  nailButcher,
  auraCrusher,
  fleshSacrificer,
  hopeSmasher,
  eaterOfSanity,
  nightmaresBearer,
  malignantMonstrosity,
  mentorOfSatan,
} = HERO_RULES

export const NO_HERO: HeroInfo = {
  id: 'none',
  name: 'Aucun héros',
  tier: 0,
  power: 'Les règles de base',
  effect: 'Tu joues seul, sans pouvoir. Bats un boss pour le rallier à ta cause.',
  boss: null,
}

/** Héros, du palier 1 au palier 8, précédés de `NO_HERO`. */
export const HEROES: readonly HeroInfo[] = [
  NO_HERO,
  {
    id: 'nail-butcher',
    name: 'Nail Butcher',
    tier: 1,
    power: 'Tous les modes',
    effect: `Une triade réussie peut ouvrir n’importe quel mode, et plus seulement la pentatonique : gamme majeure ou mineure, lydien, mixolydien, dorien, phrygien. Notes de triade et de parcours : ${percent(nailButcher.scoreFactor)} de points.`,
    boss: null,
  },
  {
    id: 'aura-crusher',
    name: 'Aura Crusher',
    tier: 2,
    power: 'Notes doubles',
    effect: `Une note peut devenir double (${Math.round(auraCrusher.chance * 100)} % des cas) : sa voisine, sur la corde d’à côté et à ${auraCrusher.maxFretStep} cases au plus, naturelle ou dièse comme elle, s’allume elle aussi en violet. Joue les deux ensemble, à ${seconds(auraCrusher.windowMs)} s d’écart au plus : réussie, la note double vaut ${auraCrusher.pairPoints.toLocaleString('fr-FR')} points.`,
    boss: null,
  },
  {
    id: 'flesh-sacrificer',
    name: 'Flesh Sacrificer',
    tier: 3,
    power: 'Notes groupées',
    effect: `Les notes peuvent arriver en grappe (${Math.round(fleshSacrificer.chance * 100)} % des cas) : ${fleshSacrificer.size} notes proches, chacune sur la même corde ou une voisine et à un ton au plus de la précédente, à jouer dans l’ordre, les suivantes visibles d’avance dans un halo violet.`,
    boss: null,
  },
  {
    id: 'hope-smasher',
    name: 'Hope Smasher',
    tier: 4,
    power: 'Faiblesses révélées',
    effect: `Tes ${hopeSmasher.notes} notes les moins mémorisées ont ${Math.round(hopeSmasher.chance * 100)} % de chances d’apparaître révélées, leur nom inscrit sur le manche ; ainsi révélées, elles ne rapportent que ${Math.round(hopeSmasher.scoreFactor * 100)} % des points.`,
    boss: `les fantômes qui tombent sur tes notes fragiles ont ${Math.round(hopeSmasher.chance * 100)} % de chances de porter leur nom ; ainsi révélés, ils ne rapportent que ${Math.round(hopeSmasher.scoreFactor * 100)} % des points.`,
  },
  {
    id: 'eater-of-sanity',
    name: 'Eater of Sanity',
    tier: 5,
    power: 'Tout ou rien',
    effect: `${percent(eaterOfSanity.scoreFactor)} sur tout le score, mais une note trouvée en plus de ${seconds(eaterOfSanity.zeroAboveMs)} s ne vaut rien.`,
    boss: `${percent(eaterOfSanity.scoreFactor)} sur tout le score, mais une frappe jugée « Bien » ne vaut rien.`,
  },
  {
    id: 'nightmares-bearer',
    name: 'Nightmares Bearer',
    tier: 6,
    power: 'Cauchemars récurrents',
    effect: `Tes ${nightmaresBearer.notes} notes les moins mémorisées, nimbées de violet, sortent ${nightmaresBearer.weight === 2 ? 'deux' : nightmaresBearer.weight} fois plus souvent, et rapportent ${percent(nightmaresBearer.scoreFactor)}.`,
    boss: `tes notes fragiles, nimbées de violet, tombent ${nightmaresBearer.weight === 2 ? 'deux' : nightmaresBearer.weight} fois plus souvent, et rapportent ${percent(nightmaresBearer.scoreFactor)}.`,
  },
  {
    id: 'malignant-monstrosity',
    name: 'Malignant Monstrosity',
    tier: 7,
    power: 'Compte à rebours',
    effect: `Chaque note porte un anneau de ${seconds(malignantMonstrosity.ringMs)} s (vide, elle est manquée), mais rapporte ${percent(malignantMonstrosity.scoreFactor)}.`,
    boss: null,
  },
  {
    id: 'mentor-of-satan',
    name: 'Mentor of Satan',
    tier: 8,
    power: 'L’épreuve ultime',
    effect: `Seules tes ${mentorOfSatan.notes} notes les moins mémorisées sortent, chacune sous un anneau un peu plus court que ton temps de réaction moyen. Elles rapportent ×${mentorOfSatan.scoreFactor}.`,
    boss: `le boss ne joue que tes notes fragiles, et chacune rapporte ×${mentorOfSatan.scoreFactor}.`,
  },
]

const BY_ID = new Map(HEROES.map((hero) => [hero.id, hero]))

/**
 * Héros qui agissent aussi contre le boss. Les autres n'y ont pas
 * d'équivalent : ni triade ni parcours de gamme (Nail Butcher), une frappe par
 * note (Aura Crusher), des notes qui arrivent déjà en file, visibles d'avance
 * (Flesh Sacrificer), une échéance déjà stricte à chaque note (Malignant
 * Monstrosity) ; ils restent sans effet au boss.
 */
export const BOSS_HEROES: readonly HeroId[] = HEROES.filter((hero) => hero.boss !== null).map(
  (hero) => hero.id,
)

/** Le héros agit-il contre le boss ? */
export const actsOnBoss = (id: HeroId): boolean => heroInfo(id).boss !== null

export function heroInfo(id: HeroId): HeroInfo {
  return BY_ID.get(id) ?? NO_HERO
}

export const isHeroId = (value: unknown): value is HeroId => BY_ID.has(value as HeroId)
