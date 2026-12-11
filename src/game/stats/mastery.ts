import { STATS_RULES } from '@/game/config'
import type { GuessResult } from '@/game/engine/types'
import { allowsPosition, type LevelConfig } from '@/game/levels/levels'

/** Case du manche : corde (0 = Mi grave) et case. */
export interface BoardPosition {
  stringIndex: number
  fret: number
}

export const positionKey = ({ stringIndex, fret }: BoardPosition): string =>
  `${stringIndex}:${fret}`

/** Une réponse sur une case : juste (1) ou non (0), et son temps de réaction (ms), `null` faute de réponse. */
export type Attempt = readonly [correct: 0 | 1, reactionMs: number | null]

/** Réponse retenue d'une partie : sa case, puis son issue (forme compacte, pour le stockage). */
export type RecordedAnswer = readonly [
  stringIndex: number,
  fret: number,
  correct: 0 | 1,
  reactionMs: number | null,
]

/** Une partie classique : son identifiant et ses réponses, dans l'ordre. */
export interface GameRecord {
  id: string
  answers: readonly RecordedAnswer[]
}

/**
 * Statistiques du manche : les réponses des dernières parties classiques
 * (`STATS_RULES.games` au plus), de la plus ancienne à la plus récente. La
 * carte ne regarde qu'elles : sur la durée, les angles morts d'un joueur
 * changent, et son historique entier les masquerait.
 */
export interface FretboardStats {
  games: readonly GameRecord[]
}

export const EMPTY_STATS: FretboardStats = { games: [] }

/** Réponse à retenir pour la carte du manche. */
export interface Answer extends BoardPosition {
  correct: boolean
  reactionMs: number | null
}

/**
 * Réponse d'une partie classique à retenir : toutes, temps écoulé compris (une
 * case qu'on n'a pas su trouver), sauf les notes du parcours de gamme, dont la
 * forme s'affiche d'avance : on les joue en suivant le dessin, pas de mémoire.
 */
export function answerOf(result: GuessResult): Answer | null {
  if (result.bonus === 'scale') return null
  const { stringIndex, fret } = result.challenge
  return { stringIndex, fret, correct: result.correct, reactionMs: result.reactionMs }
}

/**
 * Retient une réponse de la partie `gameId` : à la suite des précédentes si la
 * partie est la dernière retenue, sinon dans une nouvelle partie, qui pousse
 * la plus ancienne dehors au-delà de `STATS_RULES.games`.
 */
export function recordAnswer(
  stats: FretboardStats,
  gameId: string,
  answer: Answer,
): FretboardStats {
  const recorded: RecordedAnswer = [
    answer.stringIndex,
    answer.fret,
    answer.correct ? 1 : 0,
    answer.reactionMs,
  ]
  const last = stats.games.at(-1)
  if (last?.id === gameId) {
    return {
      games: [...stats.games.slice(0, -1), { id: gameId, answers: [...last.answers, recorded] }],
    }
  }
  return {
    games: [...stats.games, { id: gameId, answers: [recorded] }].slice(-STATS_RULES.games),
  }
}

/** Réponses des parties retenues, case par case (clé `positionKey`), dans l'ordre. */
export function attemptsByPosition(stats: FretboardStats): Map<string, Attempt[]> {
  const byPosition = new Map<string, Attempt[]>()
  for (const game of stats.games) {
    for (const [stringIndex, fret, correct, reactionMs] of game.answers) {
      const key = positionKey({ stringIndex, fret })
      const list = byPosition.get(key) ?? []
      list.push([correct, reactionMs])
      byPosition.set(key, list)
    }
  }
  return byPosition
}

/** Degré de maîtrise d'une case, du jamais joué au maîtrisé. */
export type MasteryLevel = 'unplayed' | 'unsettled' | 'weak' | 'learning' | 'mastered'

export interface Mastery {
  /** Part de réponses justes (0 → 1). */
  accuracy: number
  /** Temps de réaction moyen des réponses justes (ms), `null` s'il n'y en a pas. */
  averageMs: number | null
  /** Vitesse (0 → 1) : 1 à `fastMs` ou plus vite, 0 à `slowMs` ou au-delà. */
  speed: number
  /**
   * Maîtrise (0 → 1) : celle du point faible de la case, la plus basse de la
   * réussite (rapportée à `masteredAccuracy`) et de la vitesse ; 1 : maîtrisée.
   */
  score: number
  /** Réponses prises en compte. */
  samples: number
  level: MasteryLevel
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/** Maîtrise d'une case d'après ses réponses ; `null` si elle n'a pas été jouée. */
export function masteryOf(attempts: readonly Attempt[] | undefined): Mastery | null {
  if (!attempts || attempts.length === 0) return null
  const right = attempts.filter(([correct]) => correct === 1)
  const times = right.map(([, ms]) => ms).filter((ms): ms is number => ms !== null)
  const accuracy = right.length / attempts.length
  const averageMs = times.length ? times.reduce((sum, ms) => sum + ms, 0) / times.length : null
  const speed =
    averageMs === null
      ? 0
      : clamp01((STATS_RULES.slowMs - averageMs) / (STATS_RULES.slowMs - STATS_RULES.fastMs))
  const score = Math.min(clamp01(accuracy / STATS_RULES.masteredAccuracy), speed)
  const level: MasteryLevel =
    attempts.length < STATS_RULES.minAttempts
      ? 'unsettled'
      : score >= 1
        ? 'mastered'
        : score < STATS_RULES.weakBelow
          ? 'weak'
          : 'learning'
  return { accuracy, averageMs, speed, score, samples: attempts.length, level }
}

/** Maîtrise de chaque case jouée dans les parties retenues (clé `positionKey`). */
export function masteryMap(stats: FretboardStats): Map<string, Mastery> {
  const masteries = new Map<string, Mastery>()
  for (const [key, attempts] of attemptsByPosition(stats)) {
    const mastery = masteryOf(attempts)
    if (mastery) masteries.set(key, mastery)
  }
  return masteries
}

/** Cases de la carte : toutes celles qu'un niveau peut demander, corde par corde. */
export function boardPositions(levels: readonly LevelConfig[]): BoardPosition[] {
  const keys = new Set<string>()
  const positions: BoardPosition[] = []
  for (const level of levels) {
    for (const stringIndex of level.strings) {
      for (let fret = level.frets.min; fret <= level.frets.max; fret++) {
        // Paliers à notes naturelles : leurs dièses ne sont jamais demandés.
        if (!allowsPosition(level, stringIndex, fret)) continue
        const position = { stringIndex, fret }
        if (keys.has(positionKey(position))) continue
        keys.add(positionKey(position))
        positions.push(position)
      }
    }
  }
  return positions.sort((a, b) => a.stringIndex - b.stringIndex || a.fret - b.fret)
}

export interface StatsSummary {
  /** Parties retenues (`STATS_RULES.games` au plus). */
  games: number
  /** Réponses de ces parties. */
  answers: number
  /** Part de réponses justes, `null` sans réponse. */
  accuracy: number | null
  /** Temps de réaction moyen des réponses justes (ms), `null` sans réponse juste. */
  averageMs: number | null
  /** Cases de la carte jouées, et maîtrisées, sur leur total. */
  played: number
  mastered: number
  total: number
}

/** Allure du joueur sur les parties retenues (voir `playerPace`). */
export interface PlayerPace {
  /** Réponses retenues, justes ou non (temps écoulé compris). */
  answers: number
  /** Part de réponses justes (0 → 1), `null` sans réponse. */
  accuracy: number | null
  /** Temps de réaction moyen des réponses justes chronométrées (ms), `null` sans réponse juste. */
  averageMs: number | null
  /** Réponses justes chronométrées sur lesquelles repose ce temps moyen. */
  samples: number
}

/**
 * Allure du joueur sur les parties retenues : sa réussite, et son temps de
 * réaction moyen, celui des réponses justes chronométrées (une erreur n'a rien
 * trouvé). Ce sont la réussite et le temps moyen du bilan de l'écran
 * Statistiques ; ensemble, ils calent aussi l'arcade.
 */
export function playerPace(stats: FretboardStats): PlayerPace {
  let answers = 0
  let correct = 0
  let samples = 0
  let totalMs = 0
  for (const game of stats.games) {
    for (const [, , right, ms] of game.answers) {
      answers++
      if (right !== 1) continue
      correct++
      if (ms !== null) {
        samples++
        totalMs += ms
      }
    }
  }
  return {
    answers,
    accuracy: answers ? correct / answers : null,
    averageMs: samples ? totalMs / samples : null,
    samples,
  }
}

export function summarize(
  stats: FretboardStats,
  positions: readonly BoardPosition[],
): StatsSummary {
  const { answers, accuracy, averageMs } = playerPace(stats)
  const masteries = masteryMap(stats)
  const onBoard = positions.map((position) => masteries.get(positionKey(position)))
  return {
    games: stats.games.length,
    answers,
    accuracy,
    averageMs,
    played: onBoard.filter(Boolean).length,
    mastered: onBoard.filter((mastery) => mastery?.level === 'mastered').length,
    total: positions.length,
  }
}

/**
 * Cases d'une partition (objet de l'inventaire) : les plus fragiles d'abord,
 * de la maîtrise la plus faible à la plus haute ; au besoin, des cases jamais
 * jouées, tirées au hasard, puis les cases maîtrisées les moins sûres.
 */
export function partitionPositions(
  stats: FretboardStats,
  positions: readonly BoardPosition[],
  count: number,
  random: () => number = Math.random,
): BoardPosition[] {
  const masteries = masteryMap(stats)
  const rated = positions.map((position) => ({
    position,
    mastery: masteries.get(positionKey(position)),
  }))
  const played = rated
    .flatMap(({ position, mastery }) => (mastery ? [{ position, mastery }] : []))
    .sort((a, b) => a.mastery.score - b.mastery.score)
  const fresh = rated
    .filter(({ mastery }) => !mastery)
    .map(({ position }) => ({ position, order: random() }))
    .sort((a, b) => a.order - b.order)
  return [
    ...played.filter(({ mastery }) => mastery.level !== 'mastered'),
    ...fresh,
    ...played.filter(({ mastery }) => mastery.level === 'mastered'),
  ]
    .slice(0, count)
    .map(({ position }) => position)
}

/** Cases jugées les plus fragiles (maîtrise croissante), à travailler en priorité. */
export function weakestPositions(
  stats: FretboardStats,
  positions: readonly BoardPosition[],
  count: number,
): BoardPosition[] {
  const masteries = masteryMap(stats)
  return positions
    .flatMap((position) => {
      const mastery = masteries.get(positionKey(position))
      return mastery?.level === 'weak' || mastery?.level === 'learning'
        ? [{ position, score: mastery.score }]
        : []
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, count)
    .map(({ position }) => position)
}
