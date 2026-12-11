import { ARCADE_RULES, GAME_FEEL } from '@/game/config'
import {
  notesForPace,
  paceRating,
  worldLevels,
  type LevelConfig,
  type World,
} from '@/game/levels/levels'
import { playerPace, type FretboardStats } from '@/game/stats'

/**
 * Arcade : des parties rapides d'une minute sur tout le manche, hors de la
 * progression du monde, calées sur l'allure du joueur, erreurs comprises (voir
 * `ARCADE_RULES`). Domaine pur : l'allure et le niveau se déduisent des
 * statistiques et du monde en cours, lus par l'appelant.
 */

/** Identifiant du niveau d'arcade (ni progression, ni étoiles retenues). */
export const ARCADE_LEVEL_ID = 'arcade'

/** Index du niveau d'arcade pour le moteur : hors du monde, il n'est pas dans `LEVELS`. */
export const ARCADE_LEVEL_INDEX = -1

/** Allure d'une partie d'arcade, et d'où elle vient. */
export interface ArcadePace {
  /** Allure visée (ms par note), arrondie à 10 ms et bornée (`minReactionMs`, `maxReactionMs`). */
  reactionMs: number
  /**
   * `average` : l'allure du joueur, temps moyen et réussite de l'écran
   * Statistiques ; `default` : faute de réponses assez nombreuses, l'allure
   * d'entrée du palier en cours.
   */
  source: 'average' | 'default'
  /** Temps de réaction moyen des bonnes réponses chronométrées (ms), `null` sans réponse juste. */
  averageMs: number | null
  /** Part de réponses justes (0 → 1), `null` sans réponse. */
  accuracy: number | null
  /** Bonnes réponses chronométrées sur lesquelles repose le temps moyen. */
  samples: number
  /**
   * Allure ramenée dans les bornes du jeu : `fastest` (`minReactionMs`),
   * `slowest` (`maxReactionMs`), `null` si elle y tenait déjà.
   */
  bound: 'fastest' | 'slowest' | null
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * Temps qu'il faut en moyenne pour trouver une note (ms), erreurs comprises,
 * à `averageMs` de réaction moyenne (bonnes réponses) et `accuracy` de
 * réussite. Pour une note trouvée viennent en moyenne (1 − a) / a erreurs,
 * chacune aussi longue qu'une réponse et suivie de la révélation d'une erreur
 * (`holdAfterWrongMs`) ; la révélation d'une bonne réponse, `notesForPace` la
 * compte déjà. D'où (temps moyen + révélation d'erreur × (1 − a)) / a :
 * 2 s sans faute donnent 2 s ; 2 s à 90 %, 2,33 s ; 1 s à 60 %, 2,3 s.
 */
export function paceWithMistakes(averageMs: number, accuracy: number): number {
  return (averageMs + GAME_FEEL.holdAfterWrongMs * (1 - accuracy)) / accuracy
}

/**
 * Allure de la prochaine partie : le temps qu'il faut au joueur pour trouver
 * une note, erreurs comprises (`paceWithMistakes`), d'après le temps de
 * réaction moyen et la réussite de ses dernières parties classiques (les
 * mesures de l'écran Statistiques) ; sous `minAnswers` bonnes réponses
 * chronométrées, `fallbackMs` (l'allure d'entrée du palier en cours).
 * Arrondie à 10 ms, dans les bornes du jeu.
 */
export function arcadePace(stats: FretboardStats, fallbackMs: number): ArcadePace {
  const { averageMs, accuracy, samples } = playerPace(stats)
  const measured =
    averageMs !== null && accuracy !== null && samples >= ARCADE_RULES.minAnswers
      ? paceWithMistakes(averageMs, accuracy)
      : null
  const raw = measured ?? fallbackMs
  const { minReactionMs, maxReactionMs } = ARCADE_RULES
  return {
    reactionMs: Math.round(clamp(raw, minReactionMs, maxReactionMs) / 10) * 10,
    source: measured === null ? 'default' : 'average',
    averageMs,
    accuracy,
    samples,
    bound: raw < minReactionMs ? 'fastest' : raw > maxReactionMs ? 'slowest' : null,
  }
}

/**
 * Niveau d'une partie d'arcade à l'allure `reactionMs` : tout le manche, une
 * minute, et autant de notes qu'il en faut pour qu'elle se gagne tout juste à
 * cette allure, sans erreur (`notesForPace`). Les étoiles se jugent comme sur
 * un niveau du monde de même allure (`paceRating`). `naturalsOnly` : pas de
 * dièse, tant que le joueur en est aux paliers des notes naturelles.
 */
export function arcadeLevel(
  reactionMs: number,
  { naturalsOnly = false }: { naturalsOnly?: boolean } = {},
): LevelConfig {
  const { durationMs } = ARCADE_RULES
  const targetCount = notesForPace(durationMs, reactionMs)
  return {
    id: ARCADE_LEVEL_ID,
    number: 0,
    title: 'Arcade',
    targetCount,
    durationMs,
    frets: { min: 1, max: 12 },
    strings: [0, 1, 2, 3, 4, 5],
    rating: paceRating(durationMs, targetCount, reactionMs),
    ...(naturalsOnly ? { naturalsOnly: true } : {}),
  }
}

/** Une partie d'arcade prête à jouer : son allure et son niveau. */
export interface ArcadeSetup {
  pace: ArcadePace
  level: LevelConfig
}

/**
 * Partie d'arcade du moment, d'après les statistiques du joueur et son monde
 * en cours (`currentWorld`) : celui-ci fournit l'allure de repli et dit si
 * les dièses sont déjà au programme.
 */
export function arcadeSetup(stats: FretboardStats, world: World): ArcadeSetup {
  const pace = arcadePace(stats, world.targetReactionMs)
  const naturalsOnly = worldLevels(world).some(({ level }) => level.naturalsOnly === true)
  return { pace, level: arcadeLevel(pace.reactionMs, { naturalsOnly }) }
}
