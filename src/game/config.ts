/**
 * Réglages de « game feel » : tout ce qui touche au rythme ressenti.
 * Centralisés ici pour être ajustés sans fouiller les composants.
 */
export const GAME_FEEL = {
  /** Durée pendant laquelle la saisie est bloquée après une bonne réponse (ms). */
  holdAfterCorrectMs: 420,
  /** Idem après une erreur : un peu plus long pour laisser lire la bonne note. */
  holdAfterWrongMs: 950,
  /** Délai avant l'affichage de l'écran de victoire, pour laisser vivre la dernière révélation (ms). */
  victoryDelayMs: 650,
  /**
   * Délai avant l'écran « Temps écoulé » quand une révélation joue encore
   * (note révélée faute de réponse, ou erreur juste avant la fin) : le temps de lire la note (ms).
   */
  defeatDelayMs: 950,
  /** En dessous de ce temps restant, le timer passe en alerte (ms). */
  criticalTimeMs: 10_000,
  /**
   * Part du temps restant (0–1) sous laquelle un liseré rouge pulse sur le
   * pourtour de l'écran ; il s'accélère sous `criticalTimeMs`. Ce danger (ou le
   * dernier cœur) déclenche aussi les cordes neuves.
   */
  runningOutRatio: 0.25,
  /**
   * Boss final : part de vie du joueur (0–1) sous laquelle le même liseré
   * pulse (et les cordes neuves se déclenchent), et celle sous laquelle il
   * s'accélère.
   */
  bossLowLifeRatio: 0.25,
  bossCriticalLifeRatio: 0.1,
  /** Série au-delà de laquelle l'intensité des effets est maximale. */
  maxStreakIntensity: 6,
  /**
   * Décompte avant chaque partie : 3, 2, 1, puis la première note, et le temps
   * se met à courir. 0 : la partie démarre aussitôt.
   */
  startCountdownFrom: 3,
  /** Durée de chaque chiffre du décompte (ms). */
  startCountdownStepMs: 1000,
} as const

/**
 * Barème des points selon le temps de réaction (ms) : temps écoulé entre
 * l'apparition du point et la réponse. Seules les bonnes réponses marquent.
 */
export const SCORING = {
  /** Coup critique : 0,5 s ou moins. */
  criticalMs: 500,
  criticalPoints: 1000,
  /** Paliers suivants, du plus rapide au plus lent : temps strictement inférieur à `belowMs`. */
  tiers: [
    { belowMs: 1000, points: 600 },
    { belowMs: 2000, points: 400 },
    { belowMs: 3000, points: 300 },
    { belowMs: 5000, points: 200 },
    { belowMs: 10_000, points: 100 },
  ],
  /** 10 s et plus. */
  slowPoints: 50,
} as const

/**
 * Combo : trois bonnes réponses rapides d'affilée allument le manche et
 * doublent les points des notes suivantes, tant que la jauge n'est pas vide.
 */
export const COMBO_RULES = {
  /** Bonnes réponses rapides consécutives nécessaires pour déclencher le combo. */
  triggerCount: 3,
  /** Réponse « rapide » : temps de réaction strictement inférieur (ms). */
  fastReactionMs: 3000,
  /** Durée du combo à son déclenchement (ms). Les amplis l'allongeront. */
  durationMs: 6000,
  /** Recharge apportée par chaque bonne réponse rapide pendant le combo (ms). */
  rechargeMs: 2000,
  /** Plafond de la jauge (ms) : une recharge ne la fait jamais dépasser. */
  maxMs: 6000,
  /** Multiplicateur des points pendant le combo. */
  multiplier: 2,
} as const

/**
 * Coup de pouce : un joueur en difficulté (temps de réaction moyen trop long)
 * peut se voir offrir, une fois par partie, la même note plusieurs fois de suite.
 * Les répétitions ne valent ensemble qu'un cran de progression, mais l'aide
 * accorde du temps supplémentaire.
 */
export const ASSIST_RULES = {
  /** Temps de réaction moyen au-delà duquel le coup de pouce peut être offert (ms). */
  averageAboveMs: 5000,
  /** Réponses nécessaires avant de juger la moyenne. */
  minAnswers: 2,
  /** Chance d'être offert, tirée après chaque réponse tant que la moyenne dépasse le seuil. */
  chance: 0.3,
  /**
   * Bonnes réponses attendues sur la note répétée ; ensemble, elles valent un
   * seul cran de progression. Une erreur ne consomme pas de répétition : la
   * note revient jusqu'à être trouvée autant de fois.
   */
  repeats: 3,
  /** Temps ajouté à la partie quand le coup de pouce est offert (ms). */
  bonusTimeMs: 10_000,
  /**
   * `false` : la même note à des endroits différents du manche (on apprend ses positions) ;
   * `true` : exactement le même point, trois fois.
   */
  samePosition: false,
} as const

/** Notation affichée partout (piano, révélations). */
export const NOTATION = 'solfege' as const

/**
 * Bonus de mode, première étape : à tout moment de la partie, trois notes
 * peuvent former une triade jouable (fondamentale, tierce, quinte sur trois cordes voisines).
 * Trouvées toutes trois, chacune en moins de `fastReactionMs`, elles ouvrent le
 * parcours de gamme. Le combo traverse la triade sans s'éteindre, et ses notes
 * le nourrissent comme les autres ; elles ne comptent pas pour le coup de pouce.
 */
export const TRIAD_RULES = {
  /** Chance, à chaque nouvelle note où c'est possible, qu'une triade commence. */
  chance: 0.2,
  /** Triades au plus par partie (`Infinity` : aucune limite). */
  maxPerGame: Number.POSITIVE_INFINITY,
  /**
   * Notes ordinaires à jouer entre la fin d'une triade (ou de son parcours de
   * gamme) et le début de la suivante : elles ne s'enchaînent jamais.
   */
  minNotesBetween: 4,
  /**
   * Notes qu'il doit rester à trouver quand la triade commence : ses trois
   * notes, plus une, pour que la partie ne s'achève pas sur la triade.
   */
  minNotesLeft: 4,
  /** Temps de réaction maximal, par note, pour réussir la triade (ms). */
  fastReactionMs: 5000,
  /**
   * Annonce de la triade (« Trouve Fa majeur ») : durée de la pause qui la
   * précède (ms), temps de partie suspendu. 0 : la triade s'ouvre sans annonce.
   */
  introMs: 1300,
  /** Écart maximal entre la plus basse et la plus haute case de la triade. */
  maxFretSpan: 3,
  /** Qualités tirées au sort (le palier 1 ajoutera les autres). */
  qualities: ['major', 'minor'],
} as const

/**
 * Bonus de mode, seconde étape : une triade réussie dessine sur le manche la
 * forme de gamme qui la prolonge ; le joueur la parcourt du grave à l'aigu,
 * jusqu'au bout, ou jusqu'à sa première faute, qui l'interrompt. Le temps de la partie est suspendu pendant le parcours, qui ne
 * compte pas pour la progression.
 */
export const SCALE_RULES = {
  /**
   * Gammes accessibles. Sans le palier 1 débloqué, le bonus s'en tient à la
   * pentatonique ; une liste vide coupe le parcours (la triade reste).
   */
  kinds: ['pentatonic'] as readonly 'pentatonic'[],
  // Chaque note juste se paie au barème des réponses (`SCORING`), selon son
  // temps de réaction, sans multiplicateur : le combo traverse le parcours, figé.
  /**
   * Délai de chaque note du parcours (ms), égrené par un anneau comme celui des
   * triades : le temps de la partie est suspendu, mais pas celui des notes.
   * Anneau vide, la note est manquée et le parcours s'arrête là.
   */
  noteMs: 5000,
  /** Supplément pour un parcours sans faute. */
  perfectBonus: 3500,
  /**
   * Annonce du supplément (ms) : son montant s'abat en grand sur le manche, le
   * temps de la partie toujours figé ; brève, pour ne pas casser l'élan.
   */
  rewardMs: 1100,
} as const

/**
 * Notation de fin de niveau, de une à trois étoiles. Une étoile récompense le
 * niveau réussi ; les suivantes dépendent d'un indice qui mêle le score et la
 * part du temps restante :
 *
 *   indice = scoreWeight × min(1, score retenu / score de référence)
 *          + (1 − scoreWeight) × min(1, part de temps restante / referenceTimeShare)
 *
 * Le coup de pouce est neutralisé : le temps qu'il accorde ne compte pas, et ses
 * trois bonnes réponses ne pèsent qu'une note (la moyenne de leurs points).
 * Chaque niveau peut surcharger ces réglages (`LevelConfig.rating`).
 */
export const RATING_RULES = {
  /** Poids du score dans l'indice ; la part de temps restante pèse le complément. */
  scoreWeight: 0.6,
  /** Indice minimal pour deux étoiles. */
  twoStarsAt: 0.5,
  /** Indice minimal pour trois étoiles. */
  threeStarsAt: 0.85,
  /**
   * Part du temps du niveau qu'il faut garder en réserve pour la note maximale
   * côté temps (0,63 = 63 %). Figée : raccourcir le compte à rebours rend donc
   * les étoiles plus exigeantes, en même temps que le niveau. 63 % correspond
   * à une allure de 1,5 s par note sans erreur, sur 6 notes en 30 s comme sur
   * les 24 notes en 2 minutes de « Tout le manche ».
   */
  referenceTimeShare: 0.63,
  /**
   * Allure étalon (ms par note, sans erreur) : le score qu'elle rapporte, combo
   * compris, vaut la note maximale côté score (18 000 points sur 24 notes).
   */
  referencePaceMs: 1500,
  /** Étoiles au plus quand le coup de pouce a servi (3 : aucun plafond). */
  maxStarsWithAssist: 3,
}

export type RatingRules = typeof RATING_RULES

/**
 * Carte du manche (écran Statistiques) : chaque case est jugée sur ses
 * dernières réponses en partie classique, pour suivre le niveau actuel du
 * joueur plutôt que tout son historique.
 *
 * Une case maîtrisée remplit deux exigences à la fois : assez de réponses
 * justes (`masteredAccuracy`) et des réponses justes rapides en moyenne
 * (`fastMs`). En deçà, sa maîtrise est celle de son point faible : la plus
 * basse de deux notes, la réussite rapportée à l'exigence et la vitesse.
 */
export const STATS_RULES = {
  /**
   * Parties classiques retenues pour la carte du manche : les dernières seulement,
   * car les angles morts d'un joueur évoluent et son historique entier les masquerait.
   */
  games: 5,
  /** Réponses en deçà desquelles une case n'est pas encore jugée (« à confirmer »). */
  minAttempts: 3,
  /** Part de réponses justes exigée pour la maîtrise : 8 sur 10. */
  masteredAccuracy: 0.8,
  /** Temps de réaction moyen (ms) exigé pour la maîtrise : une seconde au plus. */
  fastMs: 1000,
  /** Temps de réaction moyen (ms) où la vitesse tombe à zéro : le seuil des réponses rapides du combo. */
  slowMs: COMBO_RULES.fastReactionMs,
  /** Maîtrise sous laquelle une case est fragile : moins de 4 sur 10, ou plus de 2 s en moyenne. */
  weakBelow: 0.5,
} as const

/**
 * Arcade (bouton de l'accueil) : des parties rapides d'une minute sur tout le
 * manche, hors de la progression, calées sur l'allure du joueur comme les
 * niveaux du monde le sont sur celle de leur palier : une partie se gagne
 * tout juste à l'allure visée, sans erreur (voir `notesForPace`). Cette allure
 * est le temps qu'il faut au joueur, en moyenne, pour trouver une note,
 * erreurs comprises : son temps de réaction moyen et sa réussite (écran
 * Statistiques) y entrent tous deux (voir `paceWithMistakes`), si bien qu'un
 * joueur vif mais brouillon n'est pas jugé sur sa seule vitesse. Chaque partie
 * nourrit à son tour ces mesures, et la suivante se recale.
 */
export const ARCADE_RULES = {
  /** Durée d'une partie (ms). */
  durationMs: 60_000,
  /**
   * Bonnes réponses chronométrées en deçà desquelles les mesures ne disent
   * encore rien : l'allure d'entrée du palier en cours les remplace.
   */
  minAnswers: 5,
  /** Allure la plus rapide et la plus lente qu'une partie peut viser (ms par note) : celles des paliers 8 et 0. */
  minReactionMs: 700,
  maxReactionMs: 9500,
} as const

/**
 * Boss final, façon StepMania (prototype) : les notes, tirées au hasard, partent
 * du bas de l'écran à intervalle régulier (`intervalMs`) et montent lentement
 * jusqu'à leur cible (`travelMs`) : plusieurs sont en vol à la fois, la suivante
 * déjà en route avant que la précédente n'arrive. On les joue une à une, dans
 * l'ordre d'arrivée, quand chaque fantôme touche sa cible. Sans musique pour
 * l'instant : le moteur de synchronisation viendra plus tard. Tout se règle ici
 * pendant les tests.
 */
export const BOSS_RULES = {
  /**
   * Vie du boss : réussites qu'il encaisse avant de tomber. Seules les
   * réussites le blessent ; une erreur ou un raté ne l'entame pas, et les notes
   * continuent d'arriver tant qu'il tient debout (voir `bossChartLength`).
   */
  bossLife: 30,
  /** Trajet d'un fantôme, du bas de l'écran à sa cible (ms). */
  travelMs: 6000,
  /** Écart entre deux notes (ms) : `travelMs / intervalMs` notes en vol à la fois. */
  intervalMs: 2000,
  /**
   * Notes groupées : chaque note tombe à `reachFrets` cases au plus de la
   * précédente, d'un côté ou de l'autre (toutes cordes confondues), pour que
   * l'œil n'ait pas à balayer tout le manche d'une note à l'autre. La main
   * glisse ainsi de proche en proche sur le manche au fil du combat.
   */
  reachFrets: 3,
  /**
   * À partir de ce palier, deux notes successives ne partagent jamais la même
   * case (toutes cordes confondues) : à cette cadence, l'ordre de deux notes
   * dans un même couloir ne se lit plus à leur opacité.
   */
  distinctFretFromTier: 6,
  /** Départ de la première note après le lancement du combat (ms). */
  startDelayMs: 600,
  /** Fenêtres de jugement (ms) : frapper plus tôt que `earlyMs` ne fait rien. */
  windows: { earlyMs: 180, lateMs: 220, perfectMs: 50, greatMs: 110 },
  /** Barre de vie : pleine au départ ; un raté coûte, une erreur coûte plus, une réussite recharge. */
  life: { start: 100, max: 100, miss: 6, wrong: 9, heal: { perfect: 3, great: 2.5, good: 2 } },
  /** Points par jugement réussi. */
  points: { perfect: 1000, great: 600, good: 300 },
  /**
   * Combo : après `triggerCount` réussites d'affilée, les notes suivantes valent
   * double, comme le combo classique (même multiplicateur, même bleu) ; après
   * `fireCount`, le combo s'enflamme et elles valent `fireMultiplier`. Pas de
   * jauge ici : seule une erreur ou un raté l'éteint.
   */
  combo: { triggerCount: 5, multiplier: COMBO_RULES.multiplier, fireCount: 10, fireMultiplier: 3 },
  /**
   * Notes bonus : à mi-chemin entre deux notes du boss, une note jaune plus
   * rapide peut s'intercaler (`chance` par intervalle). Frappée, elle rapporte
   * ses points multipliés par `multiplier` ; manquée ou fausse, elle ne coûte
   * rien. Elle ne blesse pas le boss, ne rend pas de vie et laisse le combo
   * tel quel. Son trajet (`travelMs`) est plus court que celui des autres.
   * Elle tombe sur une case qu'aucune autre note à l'écran n'occupe, pour que
   * son couloir n'appartienne qu'à elle (`createBossChart`) ; faute de place,
   * elle saute son tour.
   * Plus rapide, elle se juge plus large (`earlyMs`, `lateMs`) : elle arrive
   * une seconde à peine après la note précédente, et l'on doit encore lire sa
   * position. Une première mauvaise touche ne la consomme pas : on peut
   * retenter une fois tant que sa fenêtre est ouverte ; la deuxième la juge
   * fausse, sans rien coûter, si bien que balayer le clavier ne garantit plus le
   * triple : seules les deux premières touches comptent.
   */
  bonus: {
    chance: 0.3,
    travelMs: 2500,
    multiplier: 3,
    earlyMs: 350,
    lateMs: 600,
    /**
     * À partir de ce palier, la cadence ne laisse plus la place d'intercaler
     * quoi que ce soit : la note bonus ne s'ajoute plus entre deux notes, elle
     * en remplace une (`chance` par note), sur le temps, au même trajet et aux
     * mêmes fenêtres que les autres, sans seconde chance. Elle ne rapporte
     * toujours que son triple de points, et ne coûte rien manquée ou fausse.
     */
    onBeatFromTier: 6,
  },
  /**
   * Notes tenues, façon StepMania : une note naturelle du boss sur cinq
   * (`chance` ; jamais un dièse, dont la touche Maj tenue changerait les autres
   * notes au clavier) se frappe puis se maintient `durationMs`, pendant que les autres continuent
   * d'arriver et se jouent avec d'autres doigts. Tenue jusqu'au bout (au plus
   * `releaseGraceMs` d'avance), elle rapporte `points` (multipliés par le
   * combo) et rend `heal` de vie ; lâchée trop tôt, elle coûte un raté de vie
   * et rompt le combo. Une seule à la fois ; pendant qu'elle dure, et
   * `keyGapMs` après, aucune autre note ne demande sa touche, ni ne monte dans
   * son couloir.
   */
  hold: {
    chance: 0.2,
    durationMs: 4000,
    releaseGraceMs: 150,
    points: 1000,
    heal: 3,
    keyGapMs: 300,
  },
  /**
   * Étoiles d'une victoire, selon la vie restante quand le boss tombe, en
   * `parts` de la vie maximale : plus de `threeStarsAbove` parts (2/3), trois
   * étoiles ; au moins `twoStarsFrom` (1/3), deux ; en deçà, une. Une défaite
   * n'en vaut aucune. Des parts entières gardent les seuils exacts.
   */
  rating: { parts: 3, threeStarsAbove: 2, twoStarsFrom: 1 },
  /** Fondu d'un fantôme manqué, une fois la cible dépassée (ms). */
  fadeMs: 400,
  /**
   * Élan rendu à la reprise d'un combat suspendu (ms) : la note à jouer
   * n'atteint pas sa cible moins de ce délai après « Reprendre », le temps de
   * revenir au piano ; la partition recule d'autant si besoin.
   */
  resumeLeadMs: 1500,
} as const

/**
 * Mode Challenges (voir `@/game/challenges`) : chaque boss y règle sa cadence
 * sur le tempo de sa musique. Comme aux derniers paliers, une cadence serrée
 * change la donne : sous `onBeatBelowMs`, une note bonus ne s'intercale plus
 * entre deux notes, elle en remplace une, sur le temps ; sous
 * `distinctFretBelowMs`, deux notes successives ne partagent jamais la même
 * case. La vie du boss suit la durée visée d'un combat sans faute, sans
 * descendre sous celle des boss de la campagne (`minBossLife`).
 */
export const CHALLENGE_RULES = {
  onBeatBelowMs: 1300,
  distinctFretBelowMs: 1000,
  minBossLife: BOSS_RULES.bossLife,
} as const

/**
 * Gardiens : les parties 5, 10 et 15 de Neck of madness, les plus rapides de
 * leur acte. Leur combo peut s'enflammer exactement comme celui du boss : combo
 * en cours, après `fire.streak` bonnes réponses d'affilée, les notes suivantes
 * valent `fire.multiplier` au lieu du double, jusqu'à la prochaine erreur ou
 * la fin du combo. Les étoiles se jugent sans ce supplément. La première
 * victoire sur un gardien rapporte `bonusCoins` pièces de plus.
 */
/**
 * Initiation (palier 0) : le prologue qui présente clavier et manche, puis
 * le nom des notes qui s'estompe à mesure des réussites.
 */
export const INITIATION_RULES = {
  /**
   * Nom de la note, case par case : il s'affiche d'abord à `hintOpacity[levels]`,
   * baisse d'un cran à chaque note trouvée à cet endroit, puis disparaît.
   */
  hintLevels: 3,
  /** Opacité du nom à chaque cran, de 0 (effacé) à `hintLevels` (première rencontre). */
  hintOpacity: [0, 0.25, 0.5, 0.75],
  /** Erreurs à la même case, sans réussite entre elles, qui rendent son nom en entier. */
  missesToRestore: 2,
  /** Fondu au noir qui ouvre le prologue (ms). */
  openFadeMs: 2000,
  /** Fondu vers le manche, puis vers l'écran du monde (ms). */
  stageFadeMs: 1000,
  /** Apparition des notes sous les touches, toutes comprises (ms). */
  noteNamesRevealMs: 1500,
  /** Annonce de chaque corde du parcours, pendant laquelle rien ne se joue (ms). */
  stringIntroMs: 1600,
} as const

export const GUARDIAN_RULES = {
  bonusCoins: 5000,
  fire: { streak: BOSS_RULES.combo.fireCount, multiplier: BOSS_RULES.combo.fireMultiplier },
} as const

/**
 * Ressorts des parties de Neck of madness (voir `LevelModifiers`), chacun
 * annoncé avant la partie et rappelé par une icône sur sa carte.
 */
export const MODIFIER_RULES = {
  /** Points faibles : part du manche, la plus fragile, où tombent les notes. */
  weakShare: 0.5,
  /** Angles morts : cases les plus fragiles où tombent les notes. */
  blindSpots: 12,
  /** Vies : erreurs (notes manquées comprises) qui mettent fin à la partie (gardiens). */
  lives: 3,
  /**
   * Cœur en orbite : part des notes ordinaires d'une partie à vies qui portent
   * un petit cœur, tant qu'une vie manque. Trouvée, la note rend une vie.
   */
  heartChance: 0.3,
  /** Répit : les pièces du score sont multipliées. */
  coinMultiplier: 2,
  /** Répit : le combo dure plus longtemps (ms), en plus des amplis. */
  comboBonusMs: 2000,
} as const

/**
 * Butin : une note ordinaire d'une partie classique peut porter un consommable
 * en orbite, au même titre que le cœur. Trouvée, elle l'applique aussitôt,
 * pour le reste de la partie, sans passer par l'inventaire ; manquée, il est
 * perdu. N'importe quel consommable peut tomber, hormis ceux qui agissent déjà.
 * Au départ, la partie tire combien en croiser (`perTwoMinutes`, à l'échelle de
 * sa durée, jamais plus de `maxPerGame`) et répartit ces apparitions au hasard
 * sur sa progression : le rythme est assuré, sans moment prévisible.
 */
export const LOOT_RULES = {
  /** Consommables croisés sur une partie de deux minutes (bornes comprises). */
  perTwoMinutes: { min: 2, max: 4 },
  /** Consommables apparus au plus sur une même partie (trouvés ou non). */
  maxPerGame: 4,
} as const

/**
 * Objets de l'inventaire, payés en pièces. Les consommables agissent en partie
 * classique comme contre le boss, adaptés à ses règles (voir chacun) ; l'ampli,
 * dont le boss n'a pas de jauge à allonger, en partie classique seulement.
 */
export const ITEM_RULES = {
  /**
   * Lampes en surchauffe, à usage unique : un pari. Le score de la partie est
   * multiplié, et les pièces qu'il rapporte avec lui ; les étoiles, elles, se
   * jugent sur le score de base. Calibré sur des parties simulées (voir
   * `simulateClassicGame`) : un joueur moyen récupère à peu près sa mise
   * (entre 10 000 et 15 000 pièces de gain), un bon joueur la dépasse (entre
   * 15 000 et 20 000) ; un test le vérifie à chaque changement de réglage.
   */
  lamps: { price: 15_000, scoreMultiplier: 5 },
  /**
   * Partition (« Partoche de l’enfer »), à usage unique : les notes ordinaires de la partie sont tirées
   * parmi les `notes` cases les plus fragiles du joueur (écran Statistiques),
   * et chacune trouvée vaut double (`multiplier`). Comme le combo et l'anneau
   * d'une triade, ce ×2 ne s'ajoute à aucun autre : une note vaut au plus
   * double. Les étoiles se jugent sans lui.
   */
  partition: { price: 20_000, notes: 12, multiplier: 2 },
  /**
   * Tête d'ampli 50 watts, permanente : la jauge du combo gagne 2 s, à son
   * déclenchement comme en capacité (voir `COMBO_RULES`).
   */
  amp50: { price: 60_000, comboBonusMs: 2000 },
  /**
   * Tête d'ampli 100 watts, permanente, s'achète une fois l'ampli 50 W
   * installé et le remplace : la jauge du combo gagne 4 s en tout (au lieu
   * des 2 s du 50 W), à son déclenchement comme en capacité.
   */
  amp100: { price: 400_000, comboBonusMs: 4000, requires: 'amp50' },
  /**
   * Double humbucker, permanent : les cordes neuves nomment les notes
   * `revealBonusMs` de plus. Sans cordes neuves activées, il n'a pas d'effet.
   */
  humbucker: { price: 300_000, revealBonusMs: 2000 },
  /**
   * Tuner, permanent : après une note ordinaire ratée (fausse, ou manquée à
   * l'anneau), `chance` qu'elle revienne aussitôt à l'octave supérieure ou
   * inférieure, ailleurs sur le manche. En partie classique.
   */
  tuner: { price: 300_000, chance: 0.3 },
  /** Passion, permanente : `lives` vie de plus dans les parties à vies (gardiens). */
  passion: { price: 200_000, lives: 1 },
  /**
   * Médiator neuf, à usage unique : une seconde chance. Activé, il attend la
   * première partie classique perdue (temps écoulé, ou dernière vie d'un
   * gardien) et ne se consume qu'à ce moment-là : le joueur se relève là où il
   * était tombé, notes trouvées et score conservés, avec `timeShare` du temps
   * initial du niveau pour compléter les notes qui manquent (et ses vies
   * rendues). Une fois par partie ; l'annonce fige le temps `introMs`. Contre
   * le boss, au K.O., il se relève avec `bossLifeShare` de sa vie maximale,
   * sans pause : la partition continue.
   */
  pick: { price: 30_000, timeShare: 0.5, introMs: 1800, bossLifeShare: 0.5 },
  /**
   * Cordes neuves, à usage unique : armées à l'achat ou remportées en butin,
   * elles attendent que la partie entre en danger, selon la règle du liseré
   * rouge (dernier quart du chrono, dernier cœur ; contre le boss, vie basse).
   * Pendant les `revealMs` millisecondes de jeu qui suivent (pauses non
   * comprises), chaque note à trouver se nomme sur sa case, comme dans
   * l'initiation. La devinette devient évidente ; les points et le combo
   * comptent comme d'habitude. Une fois par partie.
   */
  strings: { price: 15_000, revealMs: 5000 },
  /**
   * Bière, à usage unique : la chance qu'une note ouvre une triade
   * (`TRIAD_RULES.chance`) est multipliée par `triadChanceMultiplier` pour la
   * partie. Les autres conditions (écart entre triades, notes restantes)
   * tiennent toujours.
   */
  beer: { price: 15_000, triadChanceMultiplier: 2 },
  /**
   * Pédale d'écho, à usage unique : une erreur isolée (fausse note ou note
   * manquée) ne rompt plus l'élan du combo ; il en faut deux d'affilée. Elle
   * épargne la série qui allume le combo (trois réponses rapides) et celle qui
   * enflamme le combo d'un gardien. La série affichée en fin de partie, elle,
   * reste honnête.
   */
  echo: { price: 10_000 },
} as const

/**
 * Pièces : la monnaie du jeu, gagnée à la fin de chaque partie, victoire ou
 * non. Le score s'y convertit (1 000 points = 100 pièces) ; une victoire, en
 * mode classique comme contre le boss, rapporte en plus une prime selon les
 * étoiles obtenues. L'initiation n'en verse que la moitié.
 */
export const COIN_RULES = {
  /** Points pour une pièce : 1 000 points = 100 pièces (arrondi à la pièce inférieure). */
  pointsPerCoin: 10,
  /** Prime de victoire selon les étoiles : rang 0 (aucune étoile) à 3. */
  starBonus: [0, 100, 300, 700],
  /** Part des pièces versée par l'initiation (palier 0) : score, étoiles et gardien, boss compris. */
  initiationShare: 0.5,
} as const

/**
 * Héros : les boss vaincus, choisis dans l'inventaire (un seul à la fois),
 * façon Mega Man. Chacun change les règles de la partie classique ; le boss,
 * lui, se combat sans héros. Les facteurs de points (`scoreFactor`)
 * s'appliquent par-dessus tout le reste (combo, anneau de triade, partition),
 * et les étoiles se jugent sans eux, comme sans les lampes.
 */
export const HERO_RULES = {
  /** Palier 1 : la triade réussie ouvre n'importe quel mode, et ses notes rapportent plus. */
  nailButcher: { scoreFactor: 1.3 },
  /**
   * Palier 2 : une note ordinaire peut devenir double (`chance` à chaque
   * note) : sa voisine se tient sur une corde adjacente, à `maxFretStep` cases
   * au plus, naturelle si la note l'est, dièse sinon, et les deux se jouent
   * ensemble, la seconde touche dans les `windowMs` qui suivent la première.
   * Réussie, la note double vaut `pairPoints` au barème, quel que soit le temps.
   */
  auraCrusher: { chance: 0.2, maxFretStep: 2, windowMs: 500, pairPoints: 2000 },
  /**
   * Palier 3 : une note ordinaire peut arriver en grappe : `size` notes à la
   * fois, à `maxFretSpan` cases au plus l'une de l'autre, jouées dans l'ordre,
   * les suivantes visibles d'avance (`chance` à chaque note). Chacune suit la
   * précédente de près : à `maxStringStep` corde au plus (la même ou une
   * voisine) et à `maxFretStep` cases au plus (un ton).
   */
  fleshSacrificer: { chance: 0.25, size: 3, maxFretSpan: 3, maxStringStep: 1, maxFretStep: 2 },
  /**
   * Palier 4 : les `notes` cases les plus fragiles (écran Statistiques, cases
   * jamais jouées comprises) ont `chance` d'apparaître révélées, leur nom
   * inscrit sur le manche ; une note ainsi révélée ne rapporte que
   * `scoreFactor` de ses points.
   */
  hopeSmasher: { notes: 12, chance: 0.5, scoreFactor: 0.25 },
  /** Palier 5 : tout rapporte plus, sauf les notes trouvées en plus de `zeroAboveMs`, qui ne valent rien. */
  eaterOfSanity: { scoreFactor: 1.3, zeroAboveMs: 2000 },
  /**
   * Palier 6 : les `notes` cases les plus fragiles (écran Statistiques, cases
   * jamais jouées comprises) sortent `weight` fois plus souvent que les autres,
   * et rapportent plus.
   */
  nightmaresBearer: { notes: 12, weight: 2, scoreFactor: 1.3 },
  /** Palier 7 : chaque note ordinaire porte un anneau de `ringMs`, et rapporte plus. */
  malignantMonstrosity: { ringMs: 3000, scoreFactor: 1.5 },
  /**
   * Palier 8 : seules les `notes` cases les plus fragiles sortent, chacune sous
   * un anneau de `ringShare` fois le temps de réaction moyen du joueur (écran
   * Statistiques ; à défaut, l'allure visée du niveau), jamais moins de
   * `minRingMs` ; elles rapportent double.
   */
  mentorOfSatan: { notes: 12, ringShare: 0.9, minRingMs: 600, scoreFactor: 2 },
} as const
