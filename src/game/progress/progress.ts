import {
  WORLD,
  WORLD_OFFSETS,
  WORLDS,
  worldLevels,
  worldOfLevel,
  type LevelConfig,
  type World,
  type WorldLevel,
} from '@/game/levels/levels'

/**
 * Progression dans le monde : les étoiles de chaque partie gagnée, la
 * meilleure retenue (clé `gameKey`). Une partie perdue ne compte pas.
 */
export interface Progress {
  games: Readonly<Record<string, number>>
}

export const EMPTY_PROGRESS: Progress = { games: {} }

/** Note maximale d'une partie. */
export const MAX_STARS = 3

/** Clé d'une partie : son niveau, puis son rang (à partir de 0). */
export const gameKey = (levelId: string, game: number) => `${levelId}#${game}`

/** Retient une partie gagnée avec `stars` étoiles (une victoire en vaut au moins une), sans rien perdre d'un meilleur essai. */
export function recordWin(
  progress: Progress,
  levelId: string,
  game: number,
  stars: number,
): Progress {
  const key = gameKey(levelId, game)
  const rated = Math.min(MAX_STARS, Math.max(1, Math.floor(stars)))
  if ((progress.games[key] ?? 0) >= rated) return progress
  return { games: { ...progress.games, [key]: rated } }
}

/** Une partie à jouer : son niveau (index dans `LEVELS`) et son rang. */
export interface Slot {
  levelIndex: number
  game: number
}

/**
 * État d'un niveau ou d'une partie : maîtrisé, en cours (le prochain à jouer),
 * ou à débloquer. Tout se débloque dans l'ordre du monde.
 */
export type ProgressStatus = 'complete' | 'current' | 'locked'

export interface LevelProgress {
  levelIndex: number
  /** Étoiles de chaque partie, dans l'ordre ; 0 : pas encore gagnée. */
  stars: readonly number[]
  /** Parties gagnées. */
  won: number
  status: ProgressStatus
  /** Note du niveau maîtrisé : celle de sa partie la plus faible ; `null` avant. */
  rating: number | null
  /**
   * Partie que lance la carte du niveau : la première à gagner, ou, niveau
   * maîtrisé, la plus faible (pour l'améliorer) ; `null` tant qu'il est verrouillé.
   */
  game: number | null
}

/** Un niveau est maîtrisé quand toutes ses parties sont gagnées. */
const mastered = (progress: Progress, entry: WorldLevel) =>
  Array.from({ length: entry.games }, (_, game) => game).every(
    (game) => (progress.games[gameKey(entry.level.id, game)] ?? 0) > 0,
  )

/**
 * Une partie a déjà été gagnée dans ce monde ou un suivant : le joueur y est
 * arrivé avant l'ajout des paliers qui le précèdent (le palier 4 a longtemps
 * été le premier). Son monde reste alors ouvert, sans repasser par eux.
 */
const playedFrom = (progress: Progress, position: number) =>
  WORLDS.some((_, i) => i >= position && playedIn(progress, i))

/** Une partie a déjà été gagnée dans ce monde (position dans `WORLDS`). */
const playedIn = (progress: Progress, position: number) =>
  worldLevels(WORLDS[position]).some((entry) =>
    Array.from({ length: entry.games }, (_, game) => game).some(
      (game) => (progress.games[gameKey(entry.level.id, game)] ?? 0) > 0,
    ),
  )

/**
 * Progression de chaque niveau du monde, dans l'ordre : un niveau se débloque
 * quand le précédent est maîtrisé (toutes ses parties gagnées), et ses parties
 * se jouent dans l'ordre. Un monde s'ouvre quand tous les niveaux des
 * précédents sont maîtrisés, ou dès qu'une partie y a été gagnée (voir
 * `playedFrom`) ; ses index comptent dans `LEVELS`.
 */
export function worldProgress(progress: Progress, world: World = WORLD): LevelProgress[] {
  const position = WORLDS.indexOf(world)
  const earlier = position < 0 ? [] : WORLDS.slice(0, position)
  let unlocked =
    earlier.every((previous) =>
      worldLevels(previous).every((entry) => mastered(progress, entry)),
    ) ||
    (position >= 0 && playedFrom(progress, position))
  let levelIndex = position < 0 ? 0 : WORLD_OFFSETS[position]
  return world.stages.flatMap((stage) =>
    stage.levels.map((entry: WorldLevel) => {
      const stars = Array.from(
        { length: entry.games },
        (_, game) => progress.games[gameKey(entry.level.id, game)] ?? 0,
      )
      const won = stars.filter((count) => count > 0).length
      const complete = won === entry.games
      const status: ProgressStatus = !unlocked ? 'locked' : complete ? 'complete' : 'current'
      if (!complete) unlocked = false
      const rating = complete ? Math.min(...stars) : null
      const game = status === 'locked' ? null : complete ? stars.indexOf(rating!) : stars.indexOf(0)
      return { levelIndex: levelIndex++, stars, won, status, rating, game }
    }),
  )
}

/**
 * Prochaine partie à jouer dans ce monde, ou, sans monde précisé, dans toute
 * la progression, à partir du monde le plus avancé où une partie a été gagnée
 * (un joueur arrivé au palier 4 avant l'ajout des paliers 1 à 3 y reste) ;
 * `null` quand tout est maîtrisé.
 */
export function nextSlot(progress: Progress, world?: World): Slot | null {
  const furthest = WORLDS.findLastIndex((_, i) => playedIn(progress, i))
  for (const candidate of world ? [world] : WORLDS.slice(Math.max(0, furthest))) {
    const current = worldProgress(progress, candidate).find((level) => level.status === 'current')
    if (current) return { levelIndex: current.levelIndex, game: current.game! }
  }
  return null
}

/**
 * Suite d'une partie gagnée, dans son monde : la première partie encore à
 * gagner du même niveau, sinon celle du premier niveau inachevé qui le suit,
 * sinon, en dernier recours, celle du premier niveau inachevé du monde ;
 * `null` quand tout y est maîtrisé (place au boss). Le chemin part du niveau
 * joué : un niveau resté en arrière (ouvert par le raccourci de test des
 * cartes verrouillées, par exemple) ne ramène pas le joueur en arrière.
 */
export function slotAfter(progress: Progress, played: Slot): Slot | null {
  const levels = worldProgress(progress, worldOfLevel(played.levelIndex))
  const pending = (level: LevelProgress) => level.won < level.stars.length
  const target =
    levels.find((level) => level.levelIndex === played.levelIndex && pending(level)) ??
    levels.find((level) => level.levelIndex > played.levelIndex && pending(level)) ??
    levels.find(pending)
  return target ? { levelIndex: target.levelIndex, game: target.stars.indexOf(0) } : null
}

/** Monde en cours : celui de la prochaine partie, ou, tout maîtrisé, le dernier. */
export function currentWorld(progress: Progress): World {
  const slot = nextSlot(progress)
  return slot ? worldOfLevel(slot.levelIndex) : WORLDS[WORLDS.length - 1]
}

/**
 * Identifiant de progression du boss d'un palier : sa victoire se range avec
 * celles des parties (clé `gameKey(bossProgressId(tier), 0)`), et débloque son héros.
 */
export const bossProgressId = (tier: number) => `boss-t${tier}`

/** Retient une victoire contre le boss d'un palier. */
export function recordBossWin(progress: Progress, tier: number, stars: number): Progress {
  return recordWin(progress, bossProgressId(tier), 0, stars)
}

/** Le boss de ce palier a déjà été vaincu. */
export function bossBeaten(progress: Progress, tier: number): boolean {
  return (progress.games[gameKey(bossProgressId(tier), 0)] ?? 0) > 0
}

/**
 * Ce gardien a déjà été vaincu (sa partie gagnée au moins une fois) : son
 * butin est remporté, et rejoué, il ne rapporte plus rien. Toujours faux pour
 * une partie qui n'est pas un gardien.
 */
export function guardianBeaten(
  progress: Progress,
  level: Pick<LevelConfig, 'id' | 'guardian'>,
  game: number,
): boolean {
  return level.guardian === true && (progress.games[gameKey(level.id, game)] ?? 0) > 0
}

/** Le boss s'affronte une fois tous les niveaux du monde maîtrisés. */
export function bossUnlocked(progress: Progress, world: World = WORLD): boolean {
  return worldProgress(progress, world).every((level) => level.status === 'complete')
}
