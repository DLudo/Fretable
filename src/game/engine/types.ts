import type { HeroId } from '@/game/heroes/catalog'
import type { ConsumableId } from '@/game/items/catalog'
import type { LevelConfig } from '@/game/levels/levels'
import type { TriadQuality, TriadVoicing } from '@/game/music/chords'
import type { ScaleShape } from '@/game/music/scales'
import type { PitchClass } from '@/game/music/notes'

/** `starting` : décompte 3, 2, 1 avant la première note (le temps ne court pas encore). */
export type GamePhase = 'ready' | 'starting' | 'playing' | 'won' | 'lost'

/** Une note à deviner : une position sur le manche. */
export interface Challenge {
  /** Identifiant unique sur toute la session (sert de clé aux effets). */
  id: number
  stringIndex: number
  fret: number
  pc: PitchClass
  /** Note proposée par le coup de pouce (voir `AssistState`). */
  assist?: boolean
  /** Note d'une triade (voir `TriadState`). */
  triad?: boolean
  /** Note du parcours de gamme (voir `ScaleRunState`). */
  scale?: boolean
  /** Tuner : note ratée revenue à l'octave supérieure (`up`) ou inférieure (`down`). */
  octave?: 'up' | 'down'
  /** Hope Smasher : case fragile révélée, son nom inscrit sur le manche ; elle rapporte moins. */
  hint?: true
  /** Partie à vies : un petit cœur gravite autour de la note ; trouvée, elle rend une vie. */
  heart?: true
  /** Butin : un consommable gravite autour de la note ; trouvée, elle l'applique aussitôt. */
  loot?: ConsumableId
  /**
   * Aura Crusher : note double. Sa voisine, sur une corde adjacente, se joue
   * en même temps qu'elle (voir `HERO_RULES.auraCrusher`).
   */
  pair?: FretPosition & { pc: PitchClass }
}

/** Résultat d'une tentative — c'est ce que consomment les effets de révélation. */
export interface GuessResult {
  /** = `challenge.id` (une seule tentative par note). */
  id: number
  challenge: Challenge
  /** Note jouée, ou `null` si le temps s'est écoulé avant toute réponse. */
  guess: PitchClass | null
  correct: boolean
  /** Série de bonnes réponses consécutives, tentative incluse (0 après une erreur). */
  streak: number
  /** Horodatage `performance.now()` de la tentative. */
  at: number
  /** Temps de réaction (ms) depuis l'apparition du point ; `null` si le temps s'est écoulé. */
  reactionMs: number | null
  /** Points du barème, avant multiplicateur (0 sur une erreur). */
  basePoints: number
  /**
   * Multiplicateur appliqué : 2 pendant un combo ou sur une note de triade jouée
   * à temps (3 pendant le combo enflammé du boss), sinon 1.
   */
  multiplier: number
  /** Points marqués : `basePoints × multiplier`. */
  points: number
  /**
   * Cette réponse a déclenché le combo : le combo ne la multiplie pas encore,
   * mais l'anneau d'une note de triade peut la doubler.
   */
  comboTriggered: boolean
  /** Réponse à une note du coup de pouce (jamais multipliée, sans effet sur le combo). */
  assisted: boolean
  /**
   * Réponse à une note de bonus (`triad`, `scale`), qui ne compte pas pour le
   * coup de pouce. Une note de triade nourrit le combo comme les autres et vaut
   * double si elle arrive avant la fin de son anneau ou pendant un combo (sans
   * cumul : ×2 au plus) ; celles du parcours de gamme ne touchent pas au combo,
   * ne sont jamais multipliées et ne comptent pas pour la progression.
   */
  bonus?: 'triad' | 'scale'
  /**
   * Note de la partition trouvée, doublée par elle : sans elle, rien ne l'aurait
   * multipliée (combo et anneau de triade ne se cumulent pas avec ce ×2).
   */
  partition?: true
  /**
   * Note trouvée sous le combo enflammé d'un gardien (voir `GUARDIAN_RULES`) :
   * triplée au lieu de doublée. Les étoiles n'en retiennent que le double.
   */
  fire?: true
  /**
   * Facteur du héros appliqué aux points (voir `HERO_RULES`), lampes tombées
   * en butin comprises, quand il en change : les étoiles se jugent sans lui.
   * 0 : la note ne vaut rien.
   */
  heroFactor?: number
  /** Note au cœur trouvée : une vie a été rendue. */
  heart?: true
  /** Note au butin trouvée : ce consommable s'applique aussitôt, pour le reste de la partie. */
  loot?: ConsumableId
}

/**
 * Coup de pouce en cours : la même note revient jusqu'à être trouvée `total`
 * fois ; ces bonnes réponses valent ensemble un seul cran de progression.
 */
export interface AssistState {
  /** Note répétée : celle qui vient d'être révélée quand le coup de pouce a été offert. */
  pc: PitchClass
  /** Bonnes réponses attendues au total, et celles qui manquent encore. */
  total: number
  remaining: number
}

/**
 * Triade prête à être jouée, avec la forme de gamme qu'elle ouvrira si elle est
 * réussie (`null` : aucune forme ne tient sur le manche).
 */
export interface TriadPlan extends TriadVoicing {
  scale: { shape: ScaleShape; accents: readonly number[] } | null
}

/** Triade annoncée (pause « Trouve Fa majeur »), depuis `at` (`performance.now()`). */
export interface TriadIntro extends TriadPlan {
  /** Début de l'annonce : recule d'autant à la reprise d'une partie suspendue. */
  at: number
  /** Identité de l'annonce (son instant d'origine), stable d'une suspension à l'autre. */
  id: number
}

/** Triade en cours : ses trois notes sont demandées l'une après l'autre. */
export interface TriadState extends TriadPlan {
  /** Notes déjà trouvées quand la triade s'est ouverte : sa place dans la partie. */
  slot: number
  /** Index de la note demandée (0 : fondamentale, 1 : tierce, 2 : quinte). */
  step: number
  /** Toutes les réponses jusqu'ici justes, et chacune assez rapide. */
  clean: boolean
  /** Réponses fausses jusqu'ici. */
  missed: number
  /** Temps de réaction le plus long jusqu'ici (ms). */
  slowestMs: number
}

/** Issue de la dernière triade. */
export interface TriadOutcome {
  /** Identifiant de sa dernière note (sert de clé à l'annonce). */
  id: number
  root: PitchClass
  quality: TriadQuality
  /** Notes déjà trouvées quand la triade s'est ouverte (voir `TriadState.slot`). */
  slot: number
  /** Trois bonnes réponses, chacune en moins de `TRIAD_RULES.fastReactionMs`. */
  success: boolean
  /** Raison de l'échec : une erreur au moins, ou une réponse trop lente. */
  reason?: 'wrong' | 'slow'
  /** Réponses fausses. */
  missed: number
  /** Temps de réaction le plus long des trois notes (ms). */
  slowestMs: number
  /** Gamme dont le parcours s'ouvre à la suite (triade réussie et forme disponible). */
  scale?: ScaleShape['kind']
}

/**
 * Parcours de gamme en cours : la forme est jouée note après note, et s'arrête
 * à la première fausse note (ou laissée filer).
 */
export interface ScaleRunState extends ScaleShape {
  /** Index, dans `notes`, des notes de la triade d'origine (mises en valeur). */
  accents: readonly number[]
  /** Index de la note demandée. */
  step: number
  /** Issue de chaque note déjà jouée, dans l'ordre. */
  outcomes: readonly ('hit' | 'miss')[]
  /** Points gagnés jusqu'ici. */
  points: number
}

/** Issue du dernier parcours de gamme. */
export interface ScaleRunOutcome {
  /** Identifiant de sa dernière note (sert de clé à l'annonce). */
  id: number
  root: PitchClass
  quality: TriadQuality
  kind: ScaleShape['kind']
  /** Notes justes, sur le total. */
  hits: number
  total: number
  /** Points du parcours, supplément compris. */
  points: number
  perfect: boolean
  /** Supplément du parcours sans faute (0 sinon). */
  bonus: number
}

/**
 * Parcours sans faute qui vient de s'achever : son supplément s'affiche en
 * grand par-dessus le manche, partie en pause le temps de l'annonce
 * (`SCALE_RULES.rewardMs`), depuis `at`. La note suivante (`next`) la clôt.
 */
export interface ScaleReward {
  id: number
  at: number
  bonus: number
}

/**
 * Combo en cours : actif tant que le temps de jeu n'a pas atteint `endsAt`.
 * Pendant une pause (`GameState.pausedAt`), sa jauge est figée : `endsAt`
 * recule de la durée de la pause à la reprise. En pause, c'est donc `pausedAt`
 * qui tient lieu d'« instant présent » pour juger s'il court encore.
 */
export interface ComboState {
  /** Instant du déclenchement. */
  startedAt: number
  /**
   * Fin prévue, repoussée par chaque bonne réponse rapide (plafonnée, voir
   * `COMBO_RULES`) et, à la reprise, de la durée d'une pause.
   */
  endsAt: number
}

/** Case du manche : corde (0 = Mi grave) et case. */
export interface FretPosition {
  stringIndex: number
  fret: number
}

/**
 * Bonus que le joueur apporte à la partie, tirés de ses objets (voir
 * `@/game/items`), figés à son lancement.
 */
export interface Perks {
  /** Durée et capacité supplémentaires de la jauge du combo (ms). */
  comboBonusMs: number
  /**
   * Partition : cases d'où sont tirées les notes ordinaires, chacune doublée
   * quand elle est trouvée (`ITEM_RULES.partition`) ; vide sans partition.
   */
  partition: readonly FretPosition[]
  /**
   * Points faibles, angles morts : cases d'où sont tirées les notes ordinaires,
   * sans rien doubler ; vide sinon. Une partition armée l'emporte.
   */
  focus: readonly FretPosition[]
  /**
   * Médiator neuf activé : la première défaite de la partie est rattrapée
   * (`ITEM_RULES.pick`), le joueur se relève. `false` sans médiator.
   */
  revive: boolean
  /**
   * Cordes neuves armées : durée de jeu (ms) pendant laquelle chaque note se
   * nomme sur sa case, à compter du premier danger (`inDanger`) ; 0 sans elles.
   */
  revealMs: number
  /** Bière : multiplicateur de la chance d'ouvrir une triade ; 1 sans elle. */
  triadChance: number
  /** Pédale d'écho : une erreur isolée ne rompt pas l'élan du combo. */
  echo: boolean
  /** Tuner : une note ordinaire ratée peut revenir à l'octave (`ITEM_RULES.tuner`). */
  tuner: boolean
  /** Passion : vies de plus dans une partie à vies (`ITEM_RULES.passion`). */
  extraLives: number
  /** Héros choisi dans l'inventaire (voir `HERO_RULES`) ; `none` sans héros. */
  hero: HeroId
  /**
   * Cases visées par le héros : plus fréquentes (Nightmares Bearer), ou seules
   * tirées (Mentor of Satan) ; vide sinon.
   */
  heroFocus: readonly FretPosition[]
  /** Anneau du héros sur chaque note ordinaire (ms), `null` sans ; le plus court l'emporte sur celui du niveau. */
  ringMs: number | null
  /** Butin : consommables qui peuvent tomber en cours de partie, et de quoi les appliquer. */
  loot: LootStock
  /**
   * Lampes en surchauffe tombées en butin : facteur des points marqués ensuite
   * (comme celui du héros, les étoiles l'ignorent) ; 1 sans elles.
   */
  scoreFactor: number
}

/**
 * Ce que la partie sait, à son départ, pour appliquer un consommable tombé en
 * butin : ceux qui peuvent tomber (`pool`, vide : aucun butin), les cases de
 * la partoche, la durée des cordes neuves (humbucker compris).
 */
export interface LootStock {
  pool: readonly ConsumableId[]
  partition: readonly FretPosition[]
  revealMs: number
}

export const NO_LOOT: LootStock = { pool: [], partition: [], revealMs: 0 }

export const NO_PERKS: Perks = {
  comboBonusMs: 0,
  partition: [],
  focus: [],
  revive: false,
  revealMs: 0,
  triadChance: 1,
  echo: false,
  tuner: false,
  extraLives: 0,
  hero: 'none',
  heroFocus: [],
  ringMs: null,
  loot: NO_LOOT,
  scoreFactor: 1,
}

/**
 * Le joueur vient d'être relevé par le médiator neuf : la partie est en pause
 * le temps de l'annonce (`ITEM_RULES.pick.introMs`), depuis `at`.
 */
export interface Revival {
  id: number
  at: number
  /** Temps rendu (ms), ajouté à `bonusTimeMs`. */
  bonusMs: number
  /** Vies rendues (niveau à vies), 0 sinon. */
  lives: number
}

export interface GameState {
  levelIndex: number
  level: LevelConfig
  phase: GamePhase
  challenge: Challenge | null
  /** `performance.now()` à l'apparition de la note en cours : origine du temps de réaction. */
  challengeShownAt: number | null
  /** Saisie bloquée pendant la révélation. */
  locked: boolean
  correctCount: number
  mistakes: number
  streak: number
  bestStreak: number
  /**
   * Série qui nourrit le feu du combo d'un gardien : `streak`, sauf qu'avec la
   * pédale d'écho une erreur isolée ne la remet pas à zéro.
   */
  comboStreak: number
  /** Pédale d'écho : la réponse précédente était une erreur pardonnée. */
  echoHeld: boolean
  /** Score de la partie. */
  score: number
  /** Bonnes réponses rapides consécutives hors combo (le combo se déclenche à `COMBO_RULES.triggerCount`). */
  fastStreak: number
  /** Combo en cours, ou `null`. */
  combo: ComboState | null
  /** Coup de pouce en cours, ou `null`. */
  assist: AssistState | null
  /** Le coup de pouce a déjà été offert dans cette partie (une seule fois). */
  assistUsed: boolean
  /** Temps accordé en plus de `level.durationMs` (coup de pouce, médiator neuf), en ms. */
  bonusTimeMs: number
  /** Triade en cours, ou `null`. */
  triad: TriadState | null
  /** Triades commencées dans cette partie (voir `TRIAD_RULES.maxPerGame`). */
  triadsStarted: number
  /** Place de chaque triade de la partie : notes trouvées à son ouverture. */
  triadSlots: readonly number[]
  /** Notes ordinaires à jouer encore avant qu'une triade puisse recommencer. */
  triadCooldown: number
  /**
   * Triade annoncée, pas encore ouverte : la partie est en pause le temps de
   * l'annonce (`TRIAD_RULES.introMs`), depuis `at`. `null` hors annonce.
   */
  triadIntro: TriadIntro | null
  /** Annonce du médiator neuf qui vient de relever le joueur, ou `null`. */
  revival: Revival | null
  /** Le médiator neuf a déjà servi dans cette partie (une seule fois). */
  revived: boolean
  /**
   * Cordes neuves : temps de jeu (ms, pauses déduites) où elles se sont
   * déclenchées, au premier danger ; `null` tant qu'elles attendent, ou sans
   * elles. Les notes se nomment ensuite `perks.revealMs` ms de jeu.
   */
  revealFromMs: number | null
  /**
   * Erreurs pardonnées (médiator neuf, notes au cœur) : elles ne coûtent plus
   * de vie. Jamais plus que `mistakes`, ce qui borne les vies à leur maximum.
   */
  forgivenMistakes: number
  /**
   * Grappe de Flesh Sacrificer : notes qui suivront la note en cours, dans
   * l'ordre, visibles d'avance ; vide sinon.
   */
  queue: readonly FretPosition[]
  /**
   * Aura Crusher : moitié d'une note double déjà jouée (sa note, son instant),
   * qui attend l'autre dans `HERO_RULES.auraCrusher.windowMs` ; `null` sinon.
   */
  pairHalf: { pc: PitchClass; at: number } | null
  /** Issue de la dernière triade, ou `null`. */
  lastTriad: TriadOutcome | null
  /** Parcours de gamme en cours, ou `null`. */
  scaleRun: ScaleRunState | null
  /** Issue du dernier parcours de gamme, ou `null`. */
  lastScaleRun: ScaleRunOutcome | null
  /** Supplément d'un parcours sans faute en cours d'annonce, ou `null`. */
  scaleReward: ScaleReward | null
  /** Début de la pause en cours (`performance.now()`), ou `null` : le temps court. */
  pausedAt: number | null
  /** Temps de pause cumulé depuis le lancement (ms), hors pause en cours. */
  pausedMs: number
  /** Bonus du joueur pour cette partie (améliorations permanentes). */
  perks: Perks
  /**
   * Partie suspendue depuis cet instant (`performance.now()`), ou `null` : le
   * joueur n'est plus là (téléphone tourné en portrait, page masquée). Rien ne
   * se joue ; à la reprise (`resume`), tout ce qui se mesure dans le temps est
   * décalé de la durée de la suspension, comme si elle n'avait pas eu lieu.
   */
  suspendedAt: number | null
  /** `performance.now()` au début du décompte 3, 2, 1 (phase `starting`). */
  startingAt: number | null
  /** `performance.now()` au lancement du niveau : apparition de la première note. */
  startedAt: number | null
  /** `performance.now()` à la victoire ou à l'expiration du temps. */
  endedAt: number | null
  lastResult: GuessResult | null
  results: readonly GuessResult[]
}

export type GameAction =
  | { type: 'load'; levelIndex: number }
  /** Lance le décompte 3, 2, 1 ; `start` suivra à son terme. `perks` : bonus du joueur. */
  | { type: 'prepare'; now: number; perks?: Perks }
  /** Première note ; sans `perks`, ceux du décompte qui s'achève. */
  | { type: 'start'; now: number; challenge: Challenge; perks?: Perks }
  /**
   * `roll` : tirage dans [0, 1) pour le coup de pouce (injecté pour garder le
   * réducteur pur) ; absent, aucun coup de pouce n'est offert.
   */
  | { type: 'guess'; pc: PitchClass; now: number; roll?: number }
  /**
   * `triad` : la note suivante ouvre cette triade (`challenge` est sa
   * fondamentale) ; ignorée si une triade ne peut pas commencer (`canStartTriad`).
   */
  | {
      type: 'next'
      challenge: Challenge
      now: number
      triad?: TriadPlan
      /** Grappe : notes qui suivront celle-ci (voir `GameState.queue`) ; absente, la file ne change pas. */
      queue?: readonly FretPosition[]
    }
  /**
   * Annonce la triade qui va s'ouvrir : pause du temps (la jauge du combo se
   * fige avec lui), aucune réponse possible ; le `next` qui ouvre la triade
   * reprend le temps.
   * Ignorée si une triade ne peut pas commencer (`canStartTriad`).
   */
  | { type: 'announceTriad'; now: number; triad: TriadPlan }
  | { type: 'timeUp'; now: number }
  | { type: 'comboExpire'; now: number }
  /** L'anneau de la note du parcours de gamme s'est vidé : elle est manquée. */
  | { type: 'scaleNoteTimeUp'; now: number }
  /** Le délai de la note ordinaire (anneau) est écoulé : elle est manquée. */
  | { type: 'noteTimeUp'; now: number }
  /** Cordes neuves armées : la partie est entrée en danger, les notes se nomment. */
  | { type: 'revealStrings'; now: number }
  /** Suspend la partie (décompte ou jeu en cours) : voir `GameState.suspendedAt`. */
  | { type: 'suspend'; now: number }
  /** Reprend une partie suspendue. */
  | { type: 'resume'; now: number }
