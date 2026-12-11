import { ARCADE_RULES } from '@/game/config'
import {
  notesForPace,
  paceRating,
  worldLevels,
  type LevelConfig,
  type World,
} from '@/game/levels/levels'
import { reactionAverage, type FretboardStats } from '@/game/stats'

/**
 * Arcade : des parties rapides d'une minute sur tout le manche, hors de la
 * progression du monde, calées sur le temps de réaction moyen du joueur (voir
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
   * `average` : la moyenne du joueur (écran Statistiques) ; `default` : faute
   * de réponses assez nombreuses, l'allure d'entrée du palier en cours.
   */
  source: 'average' | 'default'
  /** Moyenne des bonnes réponses chronométrées (ms), `null` sans réponse juste. */
  averageMs: number | null
  /** Bonnes réponses chronométrées sur lesquelles repose la moyenne. */
  samples: number
  /**
   * Allure ramenée dans les bornes du jeu : `fastest` (`minReactionMs`),
   * `slowest` (`maxReactionMs`), `null` si elle y tenait déjà.
   */
  bound: 'fastest' | 'slowest' | null
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * Allure de la prochaine partie : le temps de réaction moyen du joueur sur ses
 * dernières parties classiques (la mesure de l'écran Statistiques), marge pour
 * les erreurs comprise (`margin`) ; sous `minAnswers` bonnes réponses,
 * `fallbackMs` (l'allure d'entrée du palier en cours, sans marge, comme ses
 * niveaux). Arrondie à 10 ms, dans les bornes du jeu.
 */
export function arcadePace(stats: FretboardStats, fallbackMs: number): ArcadePace {
  const { averageMs, samples } = reactionAverage(stats)
  const known = averageMs !== null && samples >= ARCADE_RULES.minAnswers
  const raw = known ? averageMs * (1 + ARCADE_RULES.margin) : fallbackMs
  const { minReactionMs, maxReactionMs } = ARCADE_RULES
  return {
    reactionMs: Math.round(clamp(raw, minReactionMs, maxReactionMs) / 10) * 10,
    source: known ? 'average' : 'default',
    averageMs,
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
