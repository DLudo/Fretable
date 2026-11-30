import { STATS_RULES } from '@/game/config'
import { createStoredState, useStoredState } from '@/lib/stored-state'
import {
  EMPTY_STATS,
  recordAnswer,
  type Answer,
  type FretboardStats,
  type GameRecord,
  type RecordedAnswer,
} from './mastery'

const STORAGE_KEY = 'fretable.stats.v1'

/** Partie qui recueille les réponses enregistrées avant le découpage par partie. */
const LEGACY_GAME_ID = 'legacy'

const isIndex = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

const reaction = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null

function parseAnswer(value: unknown): RecordedAnswer | null {
  if (!Array.isArray(value)) return null
  const [stringIndex, fret, correct, ms] = value as unknown[]
  if (!isIndex(stringIndex) || !isIndex(fret) || (correct !== 0 && correct !== 1)) return null
  return [stringIndex, fret, correct, reaction(ms)]
}

function parseGame(value: unknown): GameRecord | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, answers } = value as { id?: unknown; answers?: unknown }
  if (typeof id !== 'string' || id === '' || !Array.isArray(answers)) return null
  const parsed = answers
    .map(parseAnswer)
    .filter((answer): answer is RecordedAnswer => answer !== null)
  return parsed.length ? { id, answers: parsed } : null
}

/**
 * Ancien format, case par case (`positions['corde:case'].recent`) : ses
 * réponses récentes forment une seule partie, la plus ancienne, que les
 * suivantes pousseront dehors.
 */
function parseLegacy(positions: object): FretboardStats {
  const answers: RecordedAnswer[] = []
  for (const [key, value] of Object.entries(positions)) {
    const match = /^(\d+):(\d+)$/.exec(key)
    const recent = (value as { recent?: unknown } | null)?.recent
    if (!match || !Array.isArray(recent)) continue
    for (const attempt of recent) {
      const answer = Array.isArray(attempt)
        ? parseAnswer([Number(match[1]), Number(match[2]), ...(attempt as unknown[])])
        : null
      if (answer) answers.push(answer)
    }
  }
  return answers.length ? { games: [{ id: LEGACY_GAME_ID, answers }] } : EMPTY_STATS
}

/** Statistiques relues du stockage : parties et réponses illisibles écartées, parties bornées. */
function parse(raw: string | null): FretboardStats {
  if (!raw) return EMPTY_STATS
  try {
    const data = JSON.parse(raw) as { games?: unknown; positions?: unknown }
    if (Array.isArray(data.games)) {
      const games = data.games
        .map(parseGame)
        .filter((game): game is GameRecord => game !== null)
        .slice(-STATS_RULES.games)
      return { games }
    }
    if (typeof data.positions === 'object' && data.positions !== null) {
      return parseLegacy(data.positions)
    }
    return EMPTY_STATS
  } catch {
    return EMPTY_STATS
  }
}

const store = createStoredState(STORAGE_KEY, parse, EMPTY_STATS)

export function readStats(): FretboardStats {
  return store.read()
}

/**
 * Retient une réponse de la partie `gameId` (le stockage est relu juste avant :
 * rien d'un autre onglet n'est écrasé).
 */
export function rememberAnswer(gameId: string, answer: Answer): FretboardStats {
  return store.update((stats) => recordAnswer(stats, gameId, answer))
}

/** Efface les statistiques (tests, réglages). */
export function resetStats() {
  store.reset()
}

/** Statistiques du manche, mises à jour à chaque réponse (y compris depuis un autre onglet). */
export function useFretboardStats(): FretboardStats {
  return useStoredState(store)
}
