import { beforeEach, describe, expect, it, vi } from 'vitest'

import { WORLD, WORLD_LEVELS, WORLDS, worldLevels } from '@/game/levels/levels'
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
const POSITION = WORLD_LEVELS.findIndex(({ level }) => level.id === 'position-1')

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
    const levels = worldProgress(EMPTY_PROGRESS)
    expect(levels[0]).toMatchObject({ status: 'current', won: 0, rating: null, game: 0 })
    expect(levels.slice(1).every((level) => level.status === 'locked' && level.game === null)).toBe(
      true,
    )
    expect(nextSlot(EMPTY_PROGRESS)).toEqual({ levelIndex: 0, game: 0 })
  })

  it('maîtrise une corde en une seule partie gagnée, qui débloque la suivante', () => {
    const progress = winAll(EMPTY_PROGRESS, 0, [2])
    const [first, second] = worldProgress(progress)
    expect(first).toMatchObject({ status: 'complete', won: 1, rating: 2, game: 0 })
    expect(second).toMatchObject({ status: 'current', game: 0 })
    expect(nextSlot(progress)).toEqual({ levelIndex: 1, game: 0 })
  })

  it('joue les parties d’un niveau dans l’ordre', () => {
    const progress = winAll(unlockUpTo(POSITION), POSITION, [3, 2])
    expect(worldProgress(progress)[POSITION]).toMatchObject({ status: 'current', won: 2, game: 2 })
    expect(nextSlot(progress)).toEqual({ levelIndex: POSITION, game: 2 })
  })

  it('maîtrise un niveau à sa dernière partie gagnée : il vaut sa partie la plus faible, et débloque le suivant', () => {
    const stars = [3, 2, 3, 1, 3, 3, 3, 2, 3, 3]
    expect(stars).toHaveLength(WORLD_LEVELS[POSITION].games)
    const progress = winAll(unlockUpTo(POSITION), POSITION, stars)
    const levels = worldProgress(progress)
    // La carte d'un niveau maîtrisé relance sa partie la plus faible, pour l'améliorer.
    expect(levels[POSITION]).toMatchObject({ status: 'complete', rating: 1, game: 3 })
    expect(levels[POSITION + 1]).toMatchObject({ status: 'current', game: 0 })
    expect(nextSlot(progress)).toEqual({ levelIndex: POSITION + 1, game: 0 })
  })

  it('enchaîne les quinze niveaux de tout le manche, puis ouvre le boss', () => {
    const first = WORLD_LEVELS.findIndex(({ level }) => level.id === 'neck-1')
    const progress = winAll(unlockUpTo(first), first, [2])
    expect(
      worldProgress(progress)
        .slice(first, first + 3)
        .map((level) => level.status),
    ).toEqual(['complete', 'current', 'locked'])
    expect(bossUnlocked(progress)).toBe(false)
    const last = WORLD_LEVELS.length - 1
    const done = winAll(unlockUpTo(last), last, [3])
    expect(nextSlot(done)).toBeNull()
    expect(bossUnlocked(done)).toBe(true)
  })
})

describe('progression d’un palier à l’autre', () => {
  it('verrouille le palier 5 tant que le palier 4 n’est pas maîtrisé, puis l’ouvre', () => {
    const [nails, leech] = WORLDS
    expect(worldProgress(EMPTY_PROGRESS, leech).every((level) => level.status === 'locked')).toBe(
      true,
    )
    expect(currentWorld(EMPTY_PROGRESS)).toBe(nails)
    const done = unlockUpTo(worldLevels(nails).length)
    expect(bossUnlocked(done, WORLD)).toBe(true)
    expect(nextSlot(done, WORLD)).toBeNull()
    const [first] = worldProgress(done, leech)
    expect(first).toMatchObject({ status: 'current', levelIndex: worldLevels(nails).length })
    expect(nextSlot(done)).toEqual({ levelIndex: worldLevels(nails).length, game: 0 })
    expect(currentWorld(done)).toBe(leech)
    expect(bossUnlocked(done, leech)).toBe(false)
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
