import { MAX_STARS, bossBeaten, type Progress } from '@/game/progress'
import { TIERS } from '@/game/levels/levels'
import { isChallengeId, type ChallengeId } from './catalog'

/** Meilleur résultat d'un challenge vaincu : étoiles, score et série, chacun retenu à part. */
export interface ChallengeRecord {
  stars: number
  score: number
  combo: number
}

/** Records des challenges vaincus ; un challenge absent n'a jamais été vaincu. */
export type ChallengeRecords = Readonly<Partial<Record<ChallengeId, ChallengeRecord>>>

export const NO_CHALLENGE_RECORDS: ChallengeRecords = {}

/**
 * Le mode Challenges s'ouvre une fois la campagne finie : le boss du dernier
 * palier (`TIERS`) vaincu, ou le mode ouvert pour les essais (`testUnlocked`).
 */
export const challengesUnlocked = (progress: Progress, testUnlocked = false): boolean =>
  testUnlocked || bossBeaten(progress, TIERS)

/** Ce challenge a déjà été vaincu : son butin est remporté. */
export const challengeBeaten = (records: ChallengeRecords, id: ChallengeId): boolean =>
  (records[id]?.stars ?? 0) > 0

/** Challenges vaincus. */
export const beatenCount = (records: ChallengeRecords): number =>
  Object.values(records).filter((record) => (record?.stars ?? 0) > 0).length

/**
 * Retient une victoire : chaque mesure garde son meilleur (une victoire vaut au
 * moins une étoile). Rend `records` tel quel si rien ne s'améliore.
 */
export function recordChallengeWin(
  records: ChallengeRecords,
  id: ChallengeId,
  result: ChallengeRecord,
): ChallengeRecords {
  const previous = records[id]
  const stars = Math.min(MAX_STARS, Math.max(1, Math.floor(result.stars)))
  const next: ChallengeRecord = {
    stars: Math.max(previous?.stars ?? 0, stars),
    score: Math.max(previous?.score ?? 0, Math.max(0, Math.round(result.score))),
    combo: Math.max(previous?.combo ?? 0, Math.max(0, Math.round(result.combo))),
  }
  if (
    previous &&
    previous.stars === next.stars &&
    previous.score === next.score &&
    previous.combo === next.combo
  ) {
    return records
  }
  return { ...records, [id]: next }
}

const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : null

/** Records relus du stockage : challenges inconnus et valeurs illisibles écartés. */
export function parseChallengeRecords(raw: string | null): ChallengeRecords {
  if (!raw) return NO_CHALLENGE_RECORDS
  try {
    const data: unknown = JSON.parse(raw)
    if (typeof data !== 'object' || data === null) return NO_CHALLENGE_RECORDS
    const records: Partial<Record<ChallengeId, ChallengeRecord>> = {}
    for (const [id, value] of Object.entries(data)) {
      if (!isChallengeId(id) || typeof value !== 'object' || value === null) continue
      const { stars, score, combo } = value as Record<string, unknown>
      const rated = count(stars)
      if (rated === null || rated < 1 || rated > MAX_STARS) continue
      records[id] = { stars: rated, score: count(score) ?? 0, combo: count(combo) ?? 0 }
    }
    return records
  } catch {
    return NO_CHALLENGE_RECORDS
  }
}
