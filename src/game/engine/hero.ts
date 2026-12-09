import { HERO_RULES } from '@/game/config'
import { allowsPosition, type LevelConfig } from '@/game/levels/levels'
import { toPitchClass, type PitchClass } from '@/game/music/notes'
import { pitchClassAt, type Tuning } from '@/game/music/tuning'
import { DIATONIC_INTERVALS } from '@/game/music/scales'
import type { Random } from './challenge'
import type { Challenge, FretPosition, GameState, Perks } from './types'

/**
 * Facteur du héros sur les points d'une bonne réponse (voir `HERO_RULES`),
 * appliqué par-dessus les autres multiplicateurs ; 1 sans effet.
 */
export function heroFactor(
  perks: Pick<Perks, 'hero' | 'heroFocus'>,
  challenge: Challenge,
  reactionMs: number,
  kind: { assisted: boolean },
): number {
  const ordinary = !challenge.triad && !challenge.scale && !kind.assisted
  switch (perks.hero) {
    case 'nail-butcher':
      return challenge.triad || challenge.scale ? HERO_RULES.nailButcher.scoreFactor : 1
    case 'hope-smasher':
      return challenge.hint && !kind.assisted ? HERO_RULES.hopeSmasher.scoreFactor : 1
    case 'eater-of-sanity':
      return reactionMs > HERO_RULES.eaterOfSanity.zeroAboveMs
        ? 0
        : HERO_RULES.eaterOfSanity.scoreFactor
    case 'nightmares-bearer':
      return ordinary && isNightmareNote(perks, challenge)
        ? HERO_RULES.nightmaresBearer.scoreFactor
        : 1
    case 'malignant-monstrosity':
      return ordinary ? HERO_RULES.malignantMonstrosity.scoreFactor : 1
    case 'mentor-of-satan':
      return ordinary ? HERO_RULES.mentorOfSatan.scoreFactor : 1
    default:
      return 1
  }
}

const isAmong = (positions: readonly FretPosition[], at: FretPosition) =>
  positions.some((p) => p.stringIndex === at.stringIndex && p.fret === at.fret)

/**
 * Nightmares Bearer : la note à trouver est-elle l'une des cases fragiles du
 * joueur ? Note ordinaire seulement (ni triade, ni parcours de gamme, ni coup
 * de pouce) : elle rapporte plus, et le manche la nimbe de violet.
 */
export function isNightmareNote(
  perks: Pick<Perks, 'hero' | 'heroFocus'>,
  challenge: Challenge,
): boolean {
  if (perks.hero !== 'nightmares-bearer') return false
  if (challenge.triad || challenge.scale || challenge.assist) return false
  return isAmong(perks.heroFocus, challenge)
}

/**
 * Aura Crusher : tonique de la tonalité majeure que suivent les notes, celle
 * de la dernière note trouvée (hors parcours de gamme, dessiné d'avance) ;
 * `null` sans ce héros, ou tant que rien n'a été trouvé.
 */
export function heroKeyRoot(state: Pick<GameState, 'perks' | 'results'>): PitchClass | null {
  if (state.perks.hero !== 'aura-crusher') return null
  for (let i = state.results.length - 1; i >= 0; i--) {
    const r = state.results[i]
    if (r.correct && r.bonus !== 'scale') return r.challenge.pc
  }
  return null
}

/**
 * Cases jouables d'un niveau (son périmètre de tirage), sans les dièses d'un
 * niveau à notes naturelles.
 */
export function levelPositions(
  level: Pick<LevelConfig, 'strings' | 'frets' | 'naturalsOnly'>,
  tuning?: Tuning,
): FretPosition[] {
  return level.strings.flatMap((stringIndex) =>
    Array.from({ length: level.frets.max - level.frets.min + 1 }, (_, i) => ({
      stringIndex,
      fret: level.frets.min + i,
    })).filter(({ fret }) => allowsPosition(level, stringIndex, fret, tuning)),
  )
}

/** Le héros change-t-il le tirage des notes ordinaires ? */
export function heroDraws(perks: Pick<Perks, 'hero'>): boolean {
  return (
    perks.hero === 'aura-crusher' ||
    perks.hero === 'nightmares-bearer' ||
    perks.hero === 'mentor-of-satan'
  )
}

/**
 * Cases où tombent les notes ordinaires sous un héros, chacune avec son poids :
 * la partition, ou les cases visées d'un ressort, sinon celles de Mentor of
 * Satan, sinon tout le périmètre (`level`, section en cours d'une révision
 * comprise). Aura Crusher n'en garde que celles de la tonalité ; Nightmares
 * Bearer pèse plus lourd sur ses cases fragiles.
 */
export function heroPool(
  level: Pick<LevelConfig, 'strings' | 'frets' | 'naturalsOnly'>,
  tuning: Tuning,
  perks: Pick<Perks, 'hero' | 'heroFocus' | 'partition' | 'focus'>,
  keyRoot: PitchClass | null,
): { positions: FretPosition[]; weights: number[] } {
  let positions: FretPosition[] =
    perks.partition.length > 0
      ? [...perks.partition]
      : perks.hero === 'mentor-of-satan' && perks.heroFocus.length > 0
        ? [...perks.heroFocus]
        : perks.focus.length > 0
          ? [...perks.focus]
          : levelPositions(level, tuning)
  if (keyRoot !== null) {
    const key = new Set(
      DIATONIC_INTERVALS.major.map((interval) => toPitchClass(keyRoot + interval)),
    )
    const inKey = positions.filter((p) => key.has(pitchClassAt(tuning, p.stringIndex, p.fret)))
    if (inKey.length > 0) positions = inKey
  }
  const weights = positions.map((p) =>
    perks.hero === 'nightmares-bearer' && isAmong(perks.heroFocus, p)
      ? HERO_RULES.nightmaresBearer.weight
      : 1,
  )
  return { positions, weights }
}

function weightedIndex(weights: readonly number[], random: Random): number {
  const total = weights.reduce((sum, w) => sum + w, 0)
  let roll = random() * total
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i]
    if (roll < 0) return i
  }
  return weights.length - 1
}

/** Tire une note dans les cases du héros (voir `heroPool`), jamais deux fois de suite la même note. */
export function createHeroChallenge(
  id: number,
  pool: { positions: readonly FretPosition[]; weights: readonly number[] },
  tuning: Tuning,
  random: Random,
  previous?: Challenge | null,
): Challenge {
  let candidate: Challenge | null = null
  for (let attempt = 0; attempt < 32; attempt++) {
    const { stringIndex, fret } = pool.positions[weightedIndex(pool.weights, random)]
    candidate = { id, stringIndex, fret, pc: pitchClassAt(tuning, stringIndex, fret) }
    if (!previous || candidate.pc !== previous.pc) return candidate
  }
  return candidate!
}

/**
 * Flesh Sacrificer : la note `to` peut-elle suivre `from` dans une grappe ?
 * Même corde ou corde voisine, et un ton au plus (voir `HERO_RULES`).
 */
export function isClusterStep(from: FretPosition, to: FretPosition): boolean {
  const { maxStringStep, maxFretStep } = HERO_RULES.fleshSacrificer
  return (
    Math.abs(to.stringIndex - from.stringIndex) <= maxStringStep &&
    Math.abs(to.fret - from.fret) <= maxFretStep
  )
}

/**
 * Flesh Sacrificer : grappe de notes qui suivent `anchor`, toutes dans
 * `HERO_RULES.fleshSacrificer.maxFretSpan` cases, chacune tout près de la
 * précédente (`isClusterStep`) sans en répéter la note ; parmi `positions`.
 * Peut être plus courte que demandé (vide faute de place).
 */
export function createCluster(
  anchor: Challenge,
  positions: readonly FretPosition[],
  tuning: Tuning,
  random: Random,
  size: number = HERO_RULES.fleshSacrificer.size,
): FretPosition[] {
  const span = HERO_RULES.fleshSacrificer.maxFretSpan
  const cluster: FretPosition[] = []
  let low = anchor.fret
  let high = anchor.fret
  let previousPc = anchor.pc
  let previous: FretPosition = anchor
  const taken = new Set([`${anchor.stringIndex}:${anchor.fret}`])
  while (cluster.length < size - 1) {
    const candidates = positions.filter(
      (p) =>
        !taken.has(`${p.stringIndex}:${p.fret}`) &&
        Math.max(high, p.fret) - Math.min(low, p.fret) <= span &&
        isClusterStep(previous, p) &&
        pitchClassAt(tuning, p.stringIndex, p.fret) !== previousPc,
    )
    if (candidates.length === 0) break
    const next = candidates[Math.floor(random() * candidates.length) % candidates.length]
    cluster.push({ stringIndex: next.stringIndex, fret: next.fret })
    taken.add(`${next.stringIndex}:${next.fret}`)
    low = Math.min(low, next.fret)
    high = Math.max(high, next.fret)
    previousPc = pitchClassAt(tuning, next.stringIndex, next.fret)
    previous = next
  }
  return cluster
}

/**
 * Hope Smasher : la note à trouver apparaîtra-t-elle révélée, son nom inscrit
 * sur le manche ? Il faut une note ordinaire (ni triade, ni parcours de gamme,
 * ni coup de pouce) parmi les cases fragiles du joueur, puis un tirage
 * favorable (`roll` dans [0, 1)). Révélée, elle rapporte moins (`heroFactor`).
 */
export function heroHints(
  perks: Pick<Perks, 'hero' | 'heroFocus'>,
  challenge: Challenge,
  roll: number,
): boolean {
  if (perks.hero !== 'hope-smasher') return false
  if (challenge.triad || challenge.scale || challenge.assist) return false
  return isAmong(perks.heroFocus, challenge) && roll < HERO_RULES.hopeSmasher.chance
}
