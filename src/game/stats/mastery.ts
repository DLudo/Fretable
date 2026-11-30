import { STATS_RULES } from '@/game/config'
import type { GuessResult } from '@/game/engine/types'
import type { LevelConfig } from '@/game/levels/levels'

/** Une réponse sur une case : juste (1) ou non (0), et son temps de réaction (ms), `null` faute de réponse. */
export type Attempt = readonly [correct: 0 | 1, reactionMs: number | null]

/** Ce que le joueur a fait d'une case du manche. */
export interface PositionStats {
  /** Réponses depuis toujours, et les justes parmi elles. */
  attempts: number
  correct: number
  /** Somme des temps de réaction des réponses justes (ms), pour leur moyenne de toujours. */
  correctMs: number
  /** Dernières réponses, de la plus ancienne à la plus récente (`STATS_RULES.window` au plus). */
  recent: readonly Attempt[]
}

/** Statistiques du manche, case par case (clé `positionKey`). */
export interface FretboardStats {
  positions: Readonly<Record<string, PositionStats>>
}

export const EMPTY_STATS: FretboardStats = { positions: {} }

/** Case du manche : corde (0 = Mi grave) et case. */
export interface BoardPosition {
  stringIndex: number
  fret: number
}

export const positionKey = ({ stringIndex, fret }: BoardPosition): string =>
  `${stringIndex}:${fret}`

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

export function recordAnswer(stats: FretboardStats, answer: Answer): FretboardStats {
  const key = positionKey(answer)
  const previous = stats.positions[key] ?? { attempts: 0, correct: 0, correctMs: 0, recent: [] }
  const attempt: Attempt = [answer.correct ? 1 : 0, answer.reactionMs]
  return {
    positions: {
      ...stats.positions,
      [key]: {
        attempts: previous.attempts + 1,
        correct: previous.correct + (answer.correct ? 1 : 0),
        correctMs: previous.correctMs + (answer.correct ? (answer.reactionMs ?? 0) : 0),
        recent: [...previous.recent, attempt].slice(-STATS_RULES.window),
      },
    },
  }
}

/** Degré de maîtrise d'une case, du jamais joué au maîtrisé. */
export type MasteryLevel = 'unplayed' | 'unsettled' | 'weak' | 'learning' | 'mastered'

export interface Mastery {
  /** Part de réponses justes parmi les dernières (0 → 1). */
  accuracy: number
  /** Temps de réaction moyen des dernières réponses justes (ms), `null` s'il n'y en a pas. */
  averageMs: number | null
  /** Vitesse (0 → 1) : 1 à `fastMs` ou plus vite, 0 à `slowMs` ou au-delà. */
  speed: number
  /**
   * Maîtrise (0 → 1) : celle du point faible de la case, la plus basse de la
   * réussite (rapportée à `masteredAccuracy`) et de la vitesse ; 1 : maîtrisée.
   */
  score: number
  /** Dernières réponses prises en compte. */
  samples: number
  level: MasteryLevel
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/** Maîtrise d'une case d'après ses dernières réponses ; `null` si elle n'a jamais été jouée. */
export function masteryOf(stats: PositionStats | undefined): Mastery | null {
  if (!stats || stats.recent.length === 0) return null
  const { recent } = stats
  const right = recent.filter(([correct]) => correct === 1)
  const times = right.map(([, ms]) => ms).filter((ms): ms is number => ms !== null)
  const accuracy = right.length / recent.length
  const averageMs = times.length ? times.reduce((sum, ms) => sum + ms, 0) / times.length : null
  const speed =
    averageMs === null
      ? 0
      : clamp01((STATS_RULES.slowMs - averageMs) / (STATS_RULES.slowMs - STATS_RULES.fastMs))
  const score = Math.min(clamp01(accuracy / STATS_RULES.masteredAccuracy), speed)
  const level: MasteryLevel =
    recent.length < STATS_RULES.minAttempts
      ? 'unsettled'
      : score >= 1
        ? 'mastered'
        : score < STATS_RULES.weakBelow
          ? 'weak'
          : 'learning'
  return { accuracy, averageMs, speed, score, samples: recent.length, level }
}

/** Cases de la carte : toutes celles qu'un niveau peut demander, corde par corde. */
export function boardPositions(levels: readonly LevelConfig[]): BoardPosition[] {
  const keys = new Set<string>()
  const positions: BoardPosition[] = []
  for (const level of levels) {
    for (const stringIndex of level.strings) {
      for (let fret = level.frets.min; fret <= level.frets.max; fret++) {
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
  /** Réponses depuis toujours. */
  answers: number
  /** Part de réponses justes depuis toujours, `null` sans réponse. */
  accuracy: number | null
  /** Temps de réaction moyen des réponses justes depuis toujours (ms), `null` sans réponse juste. */
  averageMs: number | null
  /** Cases de la carte déjà jouées, et maîtrisées, sur leur total. */
  played: number
  mastered: number
  total: number
}

export function summarize(
  stats: FretboardStats,
  positions: readonly BoardPosition[],
): StatsSummary {
  let answers = 0
  let correct = 0
  let correctMs = 0
  for (const entry of Object.values(stats.positions)) {
    answers += entry.attempts
    correct += entry.correct
    correctMs += entry.correctMs
  }
  const masteries = positions.map((position) => masteryOf(stats.positions[positionKey(position)]))
  return {
    answers,
    accuracy: answers ? correct / answers : null,
    averageMs: correct ? correctMs / correct : null,
    played: masteries.filter(Boolean).length,
    mastered: masteries.filter((mastery) => mastery?.level === 'mastered').length,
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
  const rated = positions.map((position) => ({
    position,
    mastery: masteryOf(stats.positions[positionKey(position)]),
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
  return positions
    .flatMap((position) => {
      const mastery = masteryOf(stats.positions[positionKey(position)])
      return mastery?.level === 'weak' || mastery?.level === 'learning'
        ? [{ position, score: mastery.score }]
        : []
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, count)
    .map(({ position }) => position)
}
