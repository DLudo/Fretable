import { COMBO_RULES, SCALE_RULES, TRIAD_RULES } from '@/game/config'
import type { LevelConfig } from '@/game/levels/levels'
import { triadVoicings, type TriadQuality, type TriadVoicing } from '@/game/music/chords'
import { isSharp, toPitchClass, type PitchClass } from '@/game/music/notes'
import type { Tuning } from '@/game/music/tuning'
import type { Random } from './challenge'
import { scalePitchClasses, shapeAroundTriad, type ScaleKind } from '@/game/music/scales'
import type { Challenge, GameState, ScaleRunState, TriadPlan, TriadState } from './types'

/**
 * Multiplicateur d'une bonne réponse sur une note de triade : celui du combo si
 * elle arrive avant la fin de son anneau (`TRIAD_RULES.fastReactionMs`), même
 * quand la triade est déjà perdue ; 1 sinon. Le combo, lui, continue de tourner
 * pendant la triade : les deux ×2 ne s'additionnent pas, le plus grand l'emporte.
 */
export function triadMultiplier(reactionMs: number): number {
  return reactionMs < TRIAD_RULES.fastReactionMs ? COMBO_RULES.multiplier : 1
}

/**
 * Une triade peut-elle commencer avec la prochaine note ? Il faut une partie en
 * cours, ni triade, ni parcours de gamme, ni coup de pouce engagés, le quota de
 * la partie non atteint, assez de notes ordinaires jouées depuis la précédente
 * (`TRIAD_RULES.minNotesBetween`), et assez de notes à trouver pour que la
 * partie ne s'achève pas dessus (`TRIAD_RULES.minNotesLeft`).
 */
export function canStartTriad(
  state: Pick<
    GameState,
    'phase' | 'triad' | 'assist' | 'triadsStarted' | 'triadCooldown' | 'correctCount' | 'level'
  > &
    Partial<Pick<GameState, 'scaleRun' | 'queue'>>,
): boolean {
  return (
    state.phase === 'playing' &&
    // Custom practice : triades coupées à la demande, ou par des notes privilégiées.
    !state.level.noTriads &&
    // Une grappe (Flesh Sacrificer) se joue jusqu'au bout avant toute triade.
    !state.queue?.length &&
    state.triad === null &&
    !state.scaleRun &&
    state.assist === null &&
    state.triadCooldown <= 0 &&
    state.triadsStarted < TRIAD_RULES.maxPerGame &&
    state.level.targetCount - state.correctCount >= TRIAD_RULES.minNotesLeft
  )
}

/** La gamme ne compte-t-elle que des notes naturelles ? */
const natural = (root: PitchClass, quality: TriadQuality, kind: ScaleKind) =>
  scalePitchClasses(root, quality, kind).every((pc) => !isSharp(pc))

/** Gamme que la triade ouvrira, hors choix d'un héros : la complète sur les niveaux qui la demandent. */
const levelScaleKind = (level: Pick<LevelConfig, 'modifiers'>): ScaleKind =>
  level.modifiers?.fullScale ? 'diatonic' : 'pentatonic'

/**
 * La triade convient-elle au niveau ? Sur un niveau à notes naturelles
 * (paliers 1 et 2), ses trois notes, et la gamme qu'elle ouvrira, doivent
 * l'être aussi : Do, Fa, Sol majeurs, La, Ré, Mi mineurs, et seulement Do
 * majeur et La mineur pour la gamme complète.
 */
function suits(level: LevelConfig, root: PitchClass, quality: TriadQuality): boolean {
  return !level.naturalsOnly || natural(root, quality, levelScaleKind(level))
}

/**
 * Tire une triade jouable dans le périmètre du niveau : qualité et
 * fondamentale au hasard, puis un voicing parmi ceux qui tiennent sur le
 * manche. La fondamentale diffère de la note précédente (jamais deux fois la
 * même note d'affilée). Sur un niveau à notes naturelles, seulement une
 * triade sans dièse (voir `suits`). `null` si aucune ne convient.
 */
export function createTriadVoicing(
  level: LevelConfig,
  tuning: Tuning,
  random: Random,
  previous?: Challenge | null,
  /** Accord du fil harmonique : la triade s'y cale quand le manche le permet. */
  preferred?: { root: PitchClass; quality: TriadQuality } | null,
): TriadVoicing | null {
  const range = { frets: level.frets, strings: level.strings, maxFretSpan: TRIAD_RULES.maxFretSpan }
  if (
    preferred &&
    TRIAD_RULES.qualities.includes(preferred.quality) &&
    preferred.root !== previous?.pc &&
    suits(level, preferred.root, preferred.quality)
  ) {
    const voicings = triadVoicings(tuning, preferred.root, preferred.quality, range)
    if (voicings.length > 0) return voicings[Math.floor(random() * voicings.length)]
  }
  const quality = TRIAD_RULES.qualities[Math.floor(random() * TRIAD_RULES.qualities.length)]
  const start = Math.floor(random() * 12)
  // Fondamentales essayées dans un ordre tiré au sort ; la première qui a un voicing l'emporte.
  for (let k = 0; k < 12; k++) {
    const root = toPitchClass(start + k * 5)
    if (previous && root === previous.pc) continue
    if (!suits(level, root, quality)) continue
    const voicings = triadVoicings(tuning, root, quality, range)
    if (voicings.length > 0) return voicings[Math.floor(random() * voicings.length)]
  }
  return null
}

/** Note `step` de la triade, prête à être demandée. */
export function triadChallenge(
  id: number,
  triad: Pick<TriadState, 'notes'>,
  step: number,
): Challenge {
  const { stringIndex, fret, pc } = triad.notes[step]
  return { id, stringIndex, fret, pc, triad: true }
}

/**
 * Prépare une triade : son voicing et la forme de gamme qu'elle ouvrira si elle
 * est réussie (seulement si toutes les cordes sont jouables). `kind` impose la
 * gamme (Nail Butcher la tire au sort, voir `scaleKindsFor`) ; sans lui, la
 * pentatonique, ou la gamme complète sur les niveaux qui la demandent.
 */
export function planTriad(
  voicing: TriadVoicing,
  level: LevelConfig,
  tuning: Tuning,
  forced?: ScaleKind,
): TriadPlan {
  const allStrings = level.strings.length === tuning.strings.length
  // Retirer la pentatonique de `kinds` coupe le parcours.
  const enabled = (SCALE_RULES.kinds as readonly ScaleKind[]).includes('pentatonic')
  let kind: ScaleKind = forced ?? levelScaleKind(level)
  // Notes naturelles : un mode qui porterait un dièse cède la place à la pentatonique.
  if (level.naturalsOnly && !natural(voicing.root, voicing.quality, kind)) kind = 'pentatonic'
  return {
    ...voicing,
    scale: allStrings && enabled ? shapeAroundTriad(tuning, voicing, level.frets, kind) : null,
  }
}

/** Note `step` du parcours de gamme, prête à être demandée. */
export function scaleChallenge(
  id: number,
  run: Pick<ScaleRunState, 'notes'>,
  step: number,
): Challenge {
  const { stringIndex, fret, pc } = run.notes[step]
  return { id, stringIndex, fret, pc, scale: true }
}
