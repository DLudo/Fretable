import { COMBO_RULES, ITEM_RULES } from '@/game/config'

/** Consommables : à usage unique, activés pour une partie. */
export type ConsumableId = 'lamps' | 'partition' | 'pick' | 'strings' | 'beer' | 'echo'
/** Améliorations permanentes : achetées une fois, elles restent. */
export type UpgradeId = 'amp50' | 'amp100' | 'humbucker' | 'tuner' | 'passion'
export type ItemId = ConsumableId | UpgradeId

export interface ItemInfo<Id extends ItemId = ItemId> {
  id: Id
  kind: Id extends ConsumableId ? 'consumable' : 'upgrade'
  name: string
  /** Effet, en une phrase. */
  effect: string
  /** Prix en pièces. */
  price: number
  /** Amélioration à posséder avant de pouvoir acheter celle-ci. */
  requires?: UpgradeId
}

const percent = (share: number) => `${Math.round(share * 100)} %`

const seconds = (ms: number) => `${Math.round(ms / 100) / 10}`.replace('.', ',')

export const CONSUMABLES: readonly ItemInfo<ConsumableId>[] = [
  {
    id: 'lamps',
    kind: 'consumable',
    name: 'Lampes en surchauffe',
    effect: `Un pari : score ×${ITEM_RULES.lamps.scoreMultiplier} sur une partie ou un combat contre le boss, et les pièces avec. Un joueur moyen récupère à peu près sa mise, un bon joueur la dépasse.`,
    price: ITEM_RULES.lamps.price,
  },
  {
    id: 'partition',
    kind: 'consumable',
    name: 'Partoche de l’enfer',
    effect: `Une partie, ou un combat contre le boss, sur tes ${ITEM_RULES.partition.notes} notes les plus fragiles (hors triades et notes bonus) : chacune trouvée vaut double.`,
    price: ITEM_RULES.partition.price,
  },
  {
    id: 'pick',
    kind: 'consumable',
    name: 'Médiator neuf',
    effect: `Une seconde chance : si tu échoues une partie, tu te relèves sans rien perdre, avec ${percent(ITEM_RULES.pick.timeShare)} du temps initial pour compléter les notes ; contre le boss, avec ${percent(ITEM_RULES.pick.bossLifeShare)} de ta vie. Il ne s’use que s’il te sauve.`,
    price: ITEM_RULES.pick.price,
  },
  {
    id: 'strings',
    kind: 'consumable',
    name: 'Cordes neuves',
    effect: `Quand la partie tourne mal et que le liseré rouge s’allume (fin du chrono, dernier cœur ; contre le boss, vie basse), chaque note à trouver se nomme sur sa case pendant ${seconds(ITEM_RULES.strings.revealMs)} secondes : la devinette devient évidente.`,
    price: ITEM_RULES.strings.price,
  },
  {
    id: 'beer',
    kind: 'consumable',
    name: 'Bière',
    effect: `Une triade a ${ITEM_RULES.beer.triadChanceMultiplier === 2 ? 'deux' : ITEM_RULES.beer.triadChanceMultiplier} fois plus de chances de surgir ; contre le boss, une note bonus.`,
    price: ITEM_RULES.beer.price,
  },
  {
    id: 'echo',
    kind: 'consumable',
    name: 'Pédale d’écho',
    effect:
      'Il faut deux erreurs d’affilée, et non plus une, pour briser l’élan du combo (et le feu d’un gardien) ; contre le boss, deux échecs pour rompre le combo.',
    price: ITEM_RULES.echo.price,
  },
]

export const UPGRADES: readonly ItemInfo<UpgradeId>[] = [
  {
    id: 'amp50',
    kind: 'upgrade',
    name: 'Tête d’ampli 50 watts',
    effect: `En partie classique, la jauge du combo tient ${seconds(COMBO_RULES.durationMs + ITEM_RULES.amp50.comboBonusMs)} s au lieu de ${seconds(COMBO_RULES.durationMs)}.`,
    price: ITEM_RULES.amp50.price,
  },
  {
    id: 'amp100',
    kind: 'upgrade',
    name: 'Tête d’ampli 100 watts',
    effect: `Remplace l’ampli 50 watts : en partie classique, la jauge du combo tient ${seconds(COMBO_RULES.durationMs + ITEM_RULES.amp100.comboBonusMs)} s au lieu de ${seconds(COMBO_RULES.durationMs)}.`,
    price: ITEM_RULES.amp100.price,
    requires: ITEM_RULES.amp100.requires,
  },
  {
    id: 'humbucker',
    kind: 'upgrade',
    name: 'Double humbucker',
    effect: `Les cordes neuves nomment les notes ${seconds(ITEM_RULES.humbucker.revealBonusMs)} s de plus : ${seconds(ITEM_RULES.strings.revealMs + ITEM_RULES.humbucker.revealBonusMs)} s au lieu de ${seconds(ITEM_RULES.strings.revealMs)}.`,
    price: ITEM_RULES.humbucker.price,
  },
  {
    id: 'tuner',
    kind: 'upgrade',
    name: 'Tuner',
    effect: `En partie classique, une note ratée a ${Math.round(ITEM_RULES.tuner.chance * 100)} % de chances de revenir aussitôt, à l’octave supérieure ou inférieure, ailleurs sur le manche.`,
    price: ITEM_RULES.tuner.price,
  },
  {
    id: 'passion',
    kind: 'upgrade',
    name: 'Passion',
    effect: `Un cœur de plus : dans les parties à vies (gardiens), tu disposes de ${ITEM_RULES.passion.lives === 1 ? 'une vie supplémentaire' : `${ITEM_RULES.passion.lives} vies supplémentaires`}.`,
    price: ITEM_RULES.passion.price,
  },
]

const BY_ID = new Map<ItemId, ItemInfo>(
  [...CONSUMABLES, ...UPGRADES].map((item) => [item.id, item]),
)

export function itemInfo<Id extends ItemId>(id: Id): ItemInfo<Id> {
  return BY_ID.get(id) as ItemInfo<Id>
}

export const isConsumableId = (value: unknown): value is ConsumableId =>
  CONSUMABLES.some((item) => item.id === value)

export const isUpgradeId = (value: unknown): value is UpgradeId =>
  UPGRADES.some((item) => item.id === value)
