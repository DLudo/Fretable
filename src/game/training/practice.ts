import { GAME_FEEL } from '@/game/config'
import type { FretPosition } from '@/game/engine/types'
import { allowsPosition, paceRating, type LevelConfig } from '@/game/levels/levels'
import { isSharp, NATURAL_PCS, toPitchClass, type PitchClass } from '@/game/music/notes'
import { STANDARD_TUNING, type Tuning } from '@/game/music/tuning'
import { createStoredState, useStoredState } from '@/lib/stored-state'

/**
 * Custom practice : une séance d'entraînement que le joueur compose avant de
 * la lancer (temps de réaction, longueur, vies, notes, cordes, cases). Elle
 * se joue sur l'écran de jeu classique, hors de la progression : un anneau
 * pose son délai sur chaque note, et la séance se gagne à la dernière note
 * trouvée. Elle nourrit l'écran Statistiques, mais ne paie pas de pièces
 * (une séance trop douce ne doit pas servir de planche à billets).
 */
export interface PracticeSettings {
  /** Temps de réaction accordé à chaque note (ms) : l'anneau ; vide, la note est manquée. */
  reactionMs: number
  /** Notes à trouver pour achever la séance. */
  count: number
  /** Erreurs qui mettent fin à la séance ; `null` : sans limite. */
  lives: number | null
  /** Notes altérées (dièses) au programme, ou notes naturelles seulement. */
  sharps: boolean
  /** Notes privilégiées : seules celles-ci sont demandées (celles que permet `sharps`). */
  favored: readonly PitchClass[]
  /** Cordes jouées (0 = Mi grave). */
  strings: readonly number[]
  /** Cases jouées, incluses. */
  frets: { min: number; max: number }
  /** Triades et parcours de gamme, quand toutes les notes sont au programme. */
  triads: boolean
}

/** Bornes et crans des réglages, pour la modale comme pour la relecture. */
export const PRACTICE_LIMITS = {
  reactionMs: { min: 1000, max: 15000, step: 500 },
  counts: [20, 30, 50, 100],
  lives: [null, 5, 3, 1],
  frets: { min: 1, max: 12 },
  /** Notes distinctes qu'il faut au moins dans le périmètre : en deçà, la séance se devine. */
  minNotes: 2,
} as const

export const ALL_PCS: readonly PitchClass[] = Array.from({ length: 12 }, (_, i) => toPitchClass(i))

export const DEFAULT_PRACTICE: PracticeSettings = {
  reactionMs: 5000,
  count: 30,
  lives: null,
  sharps: false,
  favored: ALL_PCS,
  strings: [0, 1, 2, 3, 4, 5],
  frets: { min: 1, max: 12 },
  triads: true,
}

/** Identifiant du niveau d'une séance : hors du monde, ni progression ni étoiles retenues. */
export const PRACTICE_LEVEL_ID = 'custom-practice'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Notes que la séance peut demander : les privilégiées, sans les dièses s'ils sont écartés. */
export function practiceNotes(
  settings: Pick<PracticeSettings, 'sharps' | 'favored'>,
): PitchClass[] {
  return ALL_PCS.filter((pc) => settings.favored.includes(pc) && (settings.sharps || !isSharp(pc)))
}

/** Toutes les notes permises sont-elles privilégiées (aucun filtre à poser) ? */
export function allNotesFavored(settings: Pick<PracticeSettings, 'sharps' | 'favored'>): boolean {
  const allowed: readonly PitchClass[] = settings.sharps ? ALL_PCS : NATURAL_PCS
  return allowed.every((pc) => settings.favored.includes(pc))
}

/** Budget de temps d'une séance (ms), pour juger ses étoiles : chaque note à l'allure visée. */
export function practiceBudgetMs(settings: Pick<PracticeSettings, 'reactionMs' | 'count'>): number {
  return settings.count * settings.reactionMs + (settings.count - 1) * GAME_FEEL.holdAfterCorrectMs
}

/** Le niveau d'une séance, prêt pour le moteur. */
export function practiceLevel(settings: PracticeSettings): LevelConfig {
  const durationMs = practiceBudgetMs(settings)
  const filtered = !allNotesFavored(settings)
  return {
    id: PRACTICE_LEVEL_ID,
    number: 0,
    title: 'Custom practice',
    targetCount: settings.count,
    durationMs,
    frets: { ...settings.frets },
    strings: [...settings.strings].sort((a, b) => a - b),
    rating: paceRating(durationMs, settings.count, settings.reactionMs),
    modifiers: {
      ringMs: settings.reactionMs,
      ...(settings.lives === null ? {} : { lives: settings.lives }),
    },
    ...(settings.sharps ? {} : { naturalsOnly: true }),
    ...(filtered ? { notes: practiceNotes(settings) } : {}),
    ...(!settings.triads || filtered ? { noTriads: true } : {}),
  }
}

/** Cases que la séance peut demander : son périmètre, montré en aperçu sur le manche. */
export function practicePositions(
  settings: PracticeSettings,
  tuning: Tuning = STANDARD_TUNING,
): FretPosition[] {
  const level = practiceLevel(settings)
  return level.strings.flatMap((stringIndex) =>
    Array.from({ length: level.frets.max - level.frets.min + 1 }, (_, i) => ({
      stringIndex,
      fret: level.frets.min + i,
    })).filter(({ fret }) => allowsPosition(level, stringIndex, fret, tuning)),
  )
}

/** Ce qui empêche de lancer la séance, en toutes lettres ; `null` si rien. */
export function practiceIssue(
  settings: PracticeSettings,
  tuning: Tuning = STANDARD_TUNING,
): string | null {
  if (settings.strings.length === 0) return 'Choisis au moins une corde.'
  if (practiceNotes(settings).length < PRACTICE_LIMITS.minNotes)
    return `Privilégie au moins ${PRACTICE_LIMITS.minNotes} notes.`
  const level = practiceLevel(settings)
  const pcs = new Set(
    practicePositions(settings, tuning).map(({ stringIndex, fret }) =>
      toPitchClass(tuning.strings[stringIndex].midi + fret),
    ),
  )
  if (pcs.size < PRACTICE_LIMITS.minNotes)
    return `Ces cordes et ces cases (${level.frets.min} à ${level.frets.max}) ne portent pas assez de notes privilégiées : élargis le périmètre.`
  return null
}

/** Relit des réglages stockés ; ce qui est illisible reprend sa valeur par défaut. */
export function parsePractice(raw: string | null): PracticeSettings {
  if (!raw) return DEFAULT_PRACTICE
  try {
    const data = JSON.parse(raw) as Partial<Record<keyof PracticeSettings, unknown>> | null
    if (typeof data !== 'object' || data === null) return DEFAULT_PRACTICE
    const { min: fastest, max: slowest, step } = PRACTICE_LIMITS.reactionMs
    const reaction =
      typeof data.reactionMs === 'number' && Number.isFinite(data.reactionMs)
        ? clamp(Math.round(data.reactionMs / step) * step, fastest, slowest)
        : DEFAULT_PRACTICE.reactionMs
    const counts: readonly number[] = PRACTICE_LIMITS.counts
    const lives: readonly (number | null)[] = PRACTICE_LIMITS.lives
    const ints = (value: unknown, max: number): number[] | null =>
      Array.isArray(value)
        ? [...new Set(value.filter((v): v is number => Number.isInteger(v) && v >= 0 && v <= max))]
        : null
    const favored = ints(data.favored, 11)
    const strings = ints(data.strings, 5)
    const frets = data.frets as Partial<PracticeSettings['frets']> | undefined
    const min = Number.isInteger(frets?.min) ? clamp(frets!.min!, 1, 12) : 1
    const max = Number.isInteger(frets?.max) ? clamp(frets!.max!, min, 12) : 12
    return {
      reactionMs: reaction,
      count: counts.includes(data.count as number)
        ? (data.count as number)
        : DEFAULT_PRACTICE.count,
      lives: lives.includes(data.lives as number | null)
        ? (data.lives as number | null)
        : DEFAULT_PRACTICE.lives,
      sharps: typeof data.sharps === 'boolean' ? data.sharps : DEFAULT_PRACTICE.sharps,
      favored: favored ? favored.sort((a, b) => a - b).map(toPitchClass) : DEFAULT_PRACTICE.favored,
      strings: strings ? strings.sort((a, b) => a - b) : DEFAULT_PRACTICE.strings,
      frets: { min, max },
      triads: typeof data.triads === 'boolean' ? data.triads : DEFAULT_PRACTICE.triads,
    }
  } catch {
    return DEFAULT_PRACTICE
  }
}

/** Derniers réglages de séance, gardés d'une visite à l'autre. */
const practice = createStoredState<PracticeSettings>(
  'fretslayer.custom-practice.v1',
  parsePractice,
  DEFAULT_PRACTICE,
)

export const readPractice = (): PracticeSettings => practice.read()
export const usePractice = (): PracticeSettings => useStoredState(practice)
export const savePractice = (settings: PracticeSettings) => practice.update(() => settings)
export const resetPractice = () => practice.reset()
