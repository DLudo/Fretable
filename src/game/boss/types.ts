import type { FretPosition } from '@/game/engine/types'
import type { HeroId } from '@/game/heroes/catalog'
import type { ConsumableId } from '@/game/items/catalog'
import type { PitchClass } from '@/game/music/notes'

/** Note du boss : une position du manche, son départ et l'instant où la frapper. */
export interface BossNote {
  id: number
  stringIndex: number
  fret: number
  pc: PitchClass
  /** Départ du fantôme, en bas de l'écran (`performance.now()`, ms). */
  launchAt: number
  /** Instant où le fantôme atteint la cible : `launchAt + BOSS_RULES.travelMs`. */
  hitAt: number
  /**
   * Note bonus (`BOSS_RULES.bonus`) : intercalée entre deux notes, plus rapide,
   * triple si frappée, sans effet sur la vie, le boss ni le combo.
   */
  bonus?: true
  /**
   * Note bonus sur le temps (à partir de `BOSS_RULES.bonus.onBeatFromTier`) :
   * elle prend la place d'une note du boss, à sa cadence, et se juge comme
   * elle (mêmes fenêtres, sans seconde chance) ; seuls ses points changent.
   */
  onBeat?: true
  /**
   * Note tenue (`BOSS_RULES.hold`) : frappée à temps, sa touche se maintient
   * tant de ms après `hitAt`, pendant que les notes suivantes se jouent.
   */
  holdMs?: number
  /**
   * Partoche de l'enfer : note tirée parmi les cases les plus fragiles du
   * joueur ; frappée, elle vaut au moins double.
   */
  partition?: true
  /**
   * Hope Smasher : note tirée sur une case fragile du joueur, révélée (son nom
   * s'inscrit sur sa case quand vient son tour) ; elle rapporte moins.
   */
  hinted?: true
  /**
   * Nightmares Bearer : note tirée sur une case fragile du joueur, nimbée de
   * violet ; elle rapporte plus.
   */
  nightmare?: true
  /**
   * Butin : ce consommable gravite autour du fantôme. Frappée à temps, la note
   * l'applique aussitôt, pour le reste du combat ; manquée ou fausse, il est
   * perdu (voir `planBossLoot`).
   */
  loot?: ConsumableId
}

/**
 * Ce qu'apporterait un consommable tombé en butin, s'il tombe : les cases de
 * la partoche, et la durée des noms de notes des cordes neuves.
 */
export interface BossLootStock {
  partition: readonly FretPosition[]
  revealMs: number
}

export const NO_BOSS_LOOT: BossLootStock = { partition: [], revealMs: 0 }

/**
 * Consommables du joueur pour un combat (voir `ITEM_RULES`). Le score
 * multiplié des lampes ne regarde que l'affichage et les pièces ; la bière et
 * la partoche agissent sur la partition, à sa création.
 */
export interface BossPerks {
  /** Médiator neuf : au premier K.O., le joueur se relève (`ITEM_RULES.pick.bossLifeShare`). */
  revive: boolean
  /** Pédale d'écho : un échec isolé ne rompt pas le combo. */
  echo: boolean
  /** Cordes neuves armées : durée (ms) des noms de notes, comptée dès que la vie devient basse ; 0 sans elles. */
  revealMs: number
  /** Lampes tombées en butin : les réussites suivantes rapportent d'autant plus (1 sans elles). */
  scoreFactor: number
  /** Bière : chance d'une note bonus multipliée (1 sans elle), à la création de la partition comme quand elle se retaille. */
  bonusChance: number
  /** Partoche : cases d'où tirer les notes du boss (vide sans elle). */
  partition: readonly FretPosition[]
  /** Butin : ce qu'apporteraient partoche et cordes neuves, si elles tombent. */
  loot: BossLootStock
  /**
   * Héros choisi dans l'inventaire, s'il agit contre le boss (`none` sinon,
   * voir `BOSS_HEROES`) ; il en tire ses règles (`bossHeroFactor`).
   */
  hero: HeroId
  /** Cases fragiles du joueur sur le manche du boss (Hope Smasher, Nightmares Bearer, Mentor of Satan). */
  heroFocus: readonly FretPosition[]
}

export const NO_BOSS_PERKS: BossPerks = {
  revive: false,
  echo: false,
  revealMs: 0,
  scoreFactor: 1,
  bonusChance: 1,
  partition: [],
  loot: NO_BOSS_LOOT,
  hero: 'none',
  heroFocus: [],
}

/** Issue du maintien d'une note tenue : tenue jusqu'au bout, ou lâchée trop tôt. */
export interface BossHoldOutcome {
  result: 'held' | 'dropped'
  /** Fin du maintien (relâchement, ou terme atteint). */
  at: number
  /** Points rapportés (0 si lâchée). */
  points: number
}

/** Jugement d'une note : réussie (selon la précision), fausse ou manquée. */
export type BossJudgement = 'perfect' | 'great' | 'good' | 'wrong' | 'miss'

/** Issue d'une note jugée. */
export interface BossHit {
  judgement: BossJudgement
  /** Instant du jugement (frappe, ou fin de la fenêtre pour un raté). */
  at: number
  /** Écart à l'instant parfait (ms, négatif = en avance) ; `null` pour un raté. */
  deltaMs: number | null
  /** Touche jouée ; `null` pour un raté. */
  guess: PitchClass | null
  /** Multiplicateur appliqué : celui du combo, ou du bonus pour une note bonus (1 sur un échec). */
  multiplier: number
  /** Points rapportés, multiplicateur compris (0 sur un échec). */
  points: number
  /** Butin remporté par la frappe : le consommable que portait la note. */
  loot?: ConsumableId
}

/** Jugement d'une note, avant que le combo n'en fixe les points. */
export type BossJudged = Omit<BossHit, 'multiplier' | 'points' | 'loot'>

export type BossPhase = 'ready' | 'playing' | 'won' | 'lost'

export interface BossState {
  phase: BossPhase
  /** Partition : notes dans l'ordre de leur arrivée. */
  notes: readonly BossNote[]
  /** Issue de chaque note (même index que `notes`), `null` tant qu'elle n'est pas jugée. */
  hits: readonly (BossHit | null)[]
  /** Index de la première note pas encore jugée. */
  cursor: number
  /** Vie restante, de 0 à `BOSS_RULES.life.max`. */
  life: number
  /** Vie du boss : réussites qu'il peut encore encaisser ; à zéro, il est vaincu. */
  bossLife: number
  score: number
  /** Réussites d'affilée : à partir de `BOSS_RULES.combo.triggerCount`, le combo multiplie les points. */
  combo: number
  bestCombo: number
  startedAt: number | null
  endedAt: number | null
  /**
   * Note tenue en cours de maintien : sa frappe a réussi, sa touche doit rester
   * enfoncée jusqu'à son terme. Une seule à la fois.
   */
  holding: { index: number; pc: PitchClass } | null
  /** Issue du maintien de chaque note tenue (même index que `notes`), `null` sinon ou en cours. */
  holds: readonly (BossHoldOutcome | null)[]
  /** Dernière note jugée, pour les retours (piano, étiquette). */
  lastHit: (BossHit & { index: number }) | null
  /**
   * Dernière frappe restée sans jugement, pour un retour sur la note visée :
   * trop tôt (avant sa fenêtre), trop tard (la note, manquée, a déjà filé), ou
   * première mauvaise touche sur une note bonus, qui se retente une fois.
   */
  lastIgnored: { at: number; index: number; reason: 'early' | 'late' | 'wrong' } | null
  /**
   * Combat suspendu depuis cet instant, ou `null` : le joueur n'est plus là
   * (téléphone en portrait, page masquée). Rien ne se juge ; à la reprise, les
   * notes pas encore jugées partent d'autant plus tard.
   */
  suspendedAt: number | null
  /** Consommables actifs pour ce combat. */
  perks: BossPerks
  /** Pédale d'écho : l'échec précédent a été pardonné au combo. */
  echoHeld: boolean
  /** Le médiator neuf a déjà relevé le joueur dans ce combat. */
  revived: boolean
  /** Dernière résurrection par le médiator neuf : son instant, pour l'annonce. */
  revival: { id: number; at: number } | null
  /**
   * Cordes neuves : déclenchées quand la vie devient basse (`bossInDanger`),
   * elles nomment chaque note jusqu'à cet instant (repoussé par une
   * suspension) ; `null` tant qu'elles attendent, ou sans elles.
   */
  revealUntil: number | null
  /**
   * Bière ou partoche tombées en butin : les notes pas encore parties sont à
   * retailler selon elles (voir `createBossChart`, option `from`), ce dont se
   * charge `useBossGame` en envoyant `reshape`.
   */
  reshapeDue: boolean
}

export type BossAction =
  | { type: 'start'; now: number; notes: readonly BossNote[]; perks?: BossPerks }
  /** Frappe d'une touche à l'instant `at`. Trop tôt (avant la fenêtre), elle ne fait rien. */
  | { type: 'press'; pc: PitchClass; at: number }
  /** Relâchement d'une touche : met fin au maintien d'une note tenue sur cette touche. */
  | { type: 'release'; pc: PitchClass; at: number }
  /** Le temps passe : toute note dont la fenêtre est close sans frappe est manquée. */
  | { type: 'tick'; at: number }
  /** Suspend le combat en cours (voir `BossState.suspendedAt`). */
  | { type: 'suspend'; at: number }
  /** Reprend un combat suspendu. */
  | { type: 'resume'; at: number }
  /**
   * Partition retaillée (voir `BossState.reshapeDue`) : remplace `base`, la
   * partition d'où elle a été tirée ; sans effet si celle-ci a changé depuis.
   */
  | { type: 'reshape'; base: readonly BossNote[]; notes: readonly BossNote[] }
