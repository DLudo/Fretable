import { STATS_RULES } from '@/game/config'
import { createStoredState, useStoredState } from '@/lib/stored-state'
import {
  EMPTY_STATS,
  recordAnswer,
  type Answer,
  type Attempt,
  type FretboardStats,
  type PositionStats,
} from './mastery'

const STORAGE_KEY = 'fretable.stats.v1'

const count = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0

function parseAttempt(value: unknown): Attempt | null {
  if (!Array.isArray(value) || (value[0] !== 0 && value[0] !== 1)) return null
  const ms = value[1]
  return [value[0], typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? ms : null]
}

function parsePosition(value: unknown): PositionStats | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Partial<Record<keyof PositionStats, unknown>>
  const attempts = count(raw.attempts)
  const recent = (Array.isArray(raw.recent) ? raw.recent : [])
    .map(parseAttempt)
    .filter((attempt): attempt is Attempt => attempt !== null)
    .slice(-STATS_RULES.window)
  if (attempts === 0 && recent.length === 0) return null
  return {
    attempts: Math.max(attempts, recent.length),
    correct: Math.min(count(raw.correct), attempts),
    correctMs: count(raw.correctMs),
    recent,
  }
}

/** Statistiques relues du stockage : cases illisibles écartées, réponses récentes bornées. */
function parse(raw: string | null): FretboardStats {
  if (!raw) return EMPTY_STATS
  try {
    const data = JSON.parse(raw) as { positions?: unknown }
    if (typeof data.positions !== 'object' || data.positions === null) return EMPTY_STATS
    const positions: Record<string, PositionStats> = {}
    for (const [key, value] of Object.entries(data.positions)) {
      const entry = /^\d+:\d+$/.test(key) ? parsePosition(value) : null
      if (entry) positions[key] = entry
    }
    return { positions }
  } catch {
    return EMPTY_STATS
  }
}

const store = createStoredState(STORAGE_KEY, parse, EMPTY_STATS)

export function readStats(): FretboardStats {
  return store.read()
}

/** Retient une réponse sur sa case (le stockage est relu juste avant : rien d'un autre onglet n'est écrasé). */
export function rememberAnswer(answer: Answer): FretboardStats {
  return store.update((stats) => recordAnswer(stats, answer))
}

/** Efface les statistiques (tests, réglages). */
export function resetStats() {
  store.reset()
}

/** Statistiques du manche, mises à jour à chaque réponse (y compris depuis un autre onglet). */
export function useFretboardStats(): FretboardStats {
  return useStoredState(store)
}
