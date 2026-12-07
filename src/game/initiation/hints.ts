import { INITIATION_RULES } from '@/game/config'

/**
 * Noms qui s'estompent (initiation) : le nom de la note à trouver s'inscrit
 * faiblement sur le manche, puis s'efface case après case, à mesure que le
 * joueur la trouve. Deux erreurs à la même case, sans réussite entre elles,
 * le font revenir en entier, sur cette case seulement.
 */

/** Mémoire d'une case : cran du nom (0 : effacé) et erreurs depuis la dernière réussite. */
export interface HintEntry {
  level: number
  misses: number
}

/** Mémoire de toutes les cases, par clé « corde:case ». Une case absente n'a jamais été jouée. */
export type HintMemory = Readonly<Record<string, HintEntry>>

export const EMPTY_HINTS: HintMemory = {}

export const hintKey = (stringIndex: number, fret: number) => `${stringIndex}:${fret}`

const { hintLevels, hintOpacity, missesToRestore } = INITIATION_RULES

const FRESH: HintEntry = { level: hintLevels, misses: 0 }

/** Cran du nom d'une case : `hintLevels` à la première rencontre, 0 une fois effacé. */
export function hintLevel(memory: HintMemory, key: string): number {
  return memory[key]?.level ?? hintLevels
}

/** Opacité du nom à ce cran (0 : rien à afficher). */
export function opacityOfLevel(level: number): number {
  const index = Math.min(hintLevels, Math.max(0, Math.round(level)))
  return hintOpacity[index]
}

/** Opacité du nom d'une case. */
export const hintOpacityAt = (memory: HintMemory, key: string): number =>
  opacityOfLevel(hintLevel(memory, key))

/**
 * Retient une réponse à une case : trouvée, son nom baisse d'un cran et ses
 * erreurs s'oublient ; manquée (fausse note, ou temps écoulé), l'erreur est
 * comptée, et la deuxième d'affilée rend le nom en entier.
 */
export function recordHint(memory: HintMemory, key: string, correct: boolean): HintMemory {
  const entry = memory[key] ?? FRESH
  const next: HintEntry = correct
    ? { level: Math.max(0, entry.level - 1), misses: 0 }
    : entry.misses + 1 >= missesToRestore
      ? FRESH
      : { level: entry.level, misses: entry.misses + 1 }
  if (next.level === entry.level && next.misses === entry.misses && key in memory) return memory
  return { ...memory, [key]: next }
}

/** Relit une mémoire stockée ; les entrées illisibles sont écartées. */
export function parseHints(raw: string | null): HintMemory {
  if (!raw) return EMPTY_HINTS
  try {
    const data: unknown = JSON.parse(raw)
    if (typeof data !== 'object' || data === null) return EMPTY_HINTS
    const memory: Record<string, HintEntry> = {}
    for (const [key, value] of Object.entries(data)) {
      if (!/^\d+:\d+$/.test(key) || typeof value !== 'object' || value === null) continue
      const { level, misses } = value as Partial<HintEntry>
      if (!Number.isInteger(level) || !Number.isInteger(misses)) continue
      memory[key] = {
        level: Math.min(hintLevels, Math.max(0, level!)),
        misses: Math.min(missesToRestore - 1, Math.max(0, misses!)),
      }
    }
    return memory
  } catch {
    return EMPTY_HINTS
  }
}
