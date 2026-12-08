import { beforeEach, describe, expect, it, vi } from 'vitest'

import { WORLD, WORLD_LEVELS, WORLD_OFFSETS, WORLDS, worldLevels } from '@/game/levels/levels'

/** Monde d'entrée du jeu : l'initiation, avant le palier 1. */
const FIRST = WORLDS[0]
import {
  bossUnlocked,
  currentWorld,
  EMPTY_PROGRESS,
  nextSlot,
  readProgress,
  recordWin,
  rememberWin,
  resetProgress,
  worldProgress,
  type Progress,
} from '@/game/progress'

/** Gagne les parties d'un niveau, avec ces étoiles. */
const winAll = (progress: Progress, levelIndex: number, stars: readonly number[]) =>
  stars.reduce(
    (current, count, game) => recordWin(current, WORLD_LEVELS[levelIndex].level.id, game, count),
    progress,
  )
/** Maîtrise tous les niveaux avant `levelIndex` (deux étoiles par partie). */
const unlockUpTo = (levelIndex: number) =>
  WORLD_LEVELS.slice(0, levelIndex).reduce(
    (progress, { games }, i) =>
      winAll(
        progress,
        i,
        Array.from({ length: games }, () => 2),
      ),
    EMPTY_PROGRESS,
  )
/** Premier niveau de plusieurs parties : la 1re position. */
const POSITION = WORLD_LEVELS.findIndex(({ level }) => level.id === 't0-position-1')

describe('parties gagnées', () => {
  it('retiennent leur meilleure note, d’une à trois étoiles', () => {
    let progress = recordWin(EMPTY_PROGRESS, 'string-0', 0, 2)
    progress = recordWin(progress, 'string-0', 0, 1)
    expect(progress.games['string-0#0']).toBe(2)
    expect(recordWin(progress, 'string-0', 0, 5).games['string-0#0']).toBe(3)
    expect(recordWin(EMPTY_PROGRESS, 'string-0', 1, 0).games['string-0#1']).toBe(1)
  })
})

describe('progression dans le monde', () => {
  it('ouvre le monde sur la première corde, tout le reste à débloquer', () => {
    const levels = worldProgress(EMPTY_PROGRESS, FIRST)
    expect(levels[0]).toMatchObject({ status: 'current', won: 0, rating: null, game: 0 })
    expect(levels.slice(1).every((level) => level.status === 'locked' && level.game === null)).toBe(
      true,
    )
    expect(nextSlot(EMPTY_PROGRESS)).toEqual({ levelIndex: 0, game: 0 })
  })

  it('maîtrise une corde en une seule partie gagnée, qui débloque la suivante', () => {
    const progress = winAll(EMPTY_PROGRESS, 0, [2])
    const [first, second] = worldProgress(progress, FIRST)
    expect(first).toMatchObject({ status: 'complete', won: 1, rating: 2, game: 0 })
    expect(second).toMatchObject({ status: 'current', game: 0 })
    expect(nextSlot(progress)).toEqual({ levelIndex: 1, game: 0 })
  })

  it('joue les parties d’un niveau dans l’ordre', () => {
    const progress = winAll(unlockUpTo(POSITION), POSITION, [3, 2])
    expect(worldProgress(progress, FIRST)[POSITION]).toMatchObject({
      status: 'current',
      won: 2,
      game: 2,
    })
    expect(nextSlot(progress)).toEqual({ levelIndex: POSITION, game: 2 })
  })

  it('maîtrise un niveau à sa dernière partie gagnée : il vaut sa partie la plus faible, et débloque le suivant', () => {
    const stars = [3, 2, 3, 1, 3, 3, 3, 2, 3, 3]
    expect(stars).toHaveLength(WORLD_LEVELS[POSITION].games)
    const progress = winAll(unlockUpTo(POSITION), POSITION, stars)
    const levels = worldProgress(progress, FIRST)
    // La carte d'un niveau maîtrisé relance sa partie la plus faible, pour l'améliorer.
    expect(levels[POSITION]).toMatchObject({ status: 'complete', rating: 1, game: 3 })
    expect(levels[POSITION + 1]).toMatchObject({ status: 'current', game: 0 })
    expect(nextSlot(progress)).toEqual({ levelIndex: POSITION + 1, game: 0 })
  })

  it('enchaîne les quinze niveaux de tout le manche, puis ouvre le boss', () => {
    const first = WORLD_LEVELS.findIndex(({ level }) => level.id === 't0-neck-1')
    const progress = winAll(unlockUpTo(first), first, [2])
    expect(
      worldProgress(progress, FIRST)
        .slice(first, first + 3)
        .map((level) => level.status),
    ).toEqual(['complete', 'current', 'locked'])
    expect(bossUnlocked(progress, FIRST)).toBe(false)
    const last = worldLevels(FIRST).length - 1
    const done = winAll(unlockUpTo(last), last, [3])
    expect(nextSlot(done, FIRST)).toBeNull()
    expect(bossUnlocked(done, FIRST)).toBe(true)
  })
})

describe('progression d’un palier à l’autre', () => {
  const NAILS = WORLDS.indexOf(WORLD)
  const [rot, crawler] = WORLDS

  it('ouvre le jeu sur l’initiation, les paliers suivants verrouillés', () => {
    expect(FIRST.initiation).toBe(true)
    expect(nextSlot(EMPTY_PROGRESS)).toEqual({ levelIndex: 0, game: 0 })
    expect(currentWorld(EMPTY_PROGRESS)).toBe(rot)
    for (const world of WORLDS.slice(1)) {
      expect(worldProgress(EMPTY_PROGRESS, world).every((level) => level.status === 'locked')).toBe(
        true,
      )
    }
  })

  it('ouvre chaque palier quand le précédent est maîtrisé', () => {
    const done = unlockUpTo(worldLevels(rot).length)
    expect(bossUnlocked(done, rot)).toBe(true)
    expect(nextSlot(done, rot)).toBeNull()
    const [first] = worldProgress(done, crawler)
    expect(first).toMatchObject({ status: 'current', levelIndex: worldLevels(rot).length })
    expect(nextSlot(done)).toEqual({ levelIndex: worldLevels(rot).length, game: 0 })
    expect(currentWorld(done)).toBe(crawler)
    expect(bossUnlocked(done, crawler)).toBe(false)
    const leech = WORLDS[NAILS + 1]
    const toLeech = unlockUpTo(WORLD_OFFSETS[NAILS + 1])
    expect(currentWorld(toLeech)).toBe(leech)
  })

  it('laisse un joueur déjà avancé au palier 4 là où il en était', () => {
    // Progression d'avant les paliers 1 à 3 : les six cordes du palier 4.
    const legacy = ['string-0', 'string-1', 'string-2', 'string-3', 'string-4', 'string-5'].reduce(
      (progress, id) => recordWin(progress, id, 0, 2),
      EMPTY_PROGRESS,
    )
    expect(currentWorld(legacy)).toBe(WORLD)
    expect(nextSlot(legacy)).toEqual({ levelIndex: WORLD_OFFSETS[NAILS] + 6, game: 0 })
    expect(worldProgress(legacy, WORLD)[6]).toMatchObject({ status: 'current' })
    // Les paliers 1 à 3 restent jouables depuis le début, sans rien bloquer.
    expect(worldProgress(legacy, rot)[0]).toMatchObject({ status: 'current' })
    expect(worldProgress(legacy, crawler)[0]).toMatchObject({ status: 'current' })
    expect(worldProgress(legacy, WORLDS[NAILS + 1])[0]).toMatchObject({ status: 'locked' })
  })
})

describe('stockage de la progression', () => {
  const store = new Map<string, string>()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  })

  beforeEach(() => {
    store.clear()
    resetProgress()
  })

  it('retient les victoires et les conserve', () => {
    rememberWin('string-0', 0, 2)
    rememberWin('string-0', 0, 1)
    expect(readProgress().games).toEqual({ 'string-0#0': 2 })
    expect(JSON.parse(store.get('fretable.progress.v1')!).games).toEqual({ 'string-0#0': 2 })
  })

  it('écarte ce qui est illisible dans le stockage', () => {
    store.set(
      'fretable.progress.v1',
      JSON.stringify({
        games: {
          'string-1#0': 3,
          'string-1#1': 4,
          'pas une clé': 2,
          'string-1#2': 1.5,
          'neck#3': 1,
        },
      }),
    )
    // L'écriture relit le stockage (l'état n'est sinon lu qu'une fois, puis tenu en mémoire).
    rememberWin('string-0', 0, 2)
    expect(readProgress().games).toEqual({ 'string-1#0': 3, 'neck#3': 1, 'string-0#0': 2 })
  })
})
