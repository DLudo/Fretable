import { describe, expect, it } from 'vitest'

import { BOSS_RULES } from '@/game/config'
import {
  bossChartLength,
  bossReducer,
  bossRulesFor,
  createBossChart,
  createBossState,
  windowOf,
  type BossNote,
} from '@/game/boss'
import { bossLevelIndex, getLevel, WORLDS } from '@/game/levels/levels'
import { STANDARD_TUNING } from '@/game/music/tuning'

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

/** Plus grand écart (en cases) entre deux notes successives de la partition. */
const widestJump = (notes: readonly BossNote[]) =>
  notes.slice(1).reduce((gap, note, i) => Math.max(gap, Math.abs(note.fret - notes[i].fret)), 0)

describe('notes groupées sur tous les boss', () => {
  for (const world of WORLDS) {
    it(`palier ${world.tier} : jamais plus de ${BOSS_RULES.reachFrets} cases d'une note à la suivante`, () => {
      const level = getLevel(bossLevelIndex(world))
      for (let seed = 1; seed <= 20; seed++) {
        const notes = createBossChart(level, STANDARD_TUNING, seeded(seed), 0, bossRulesFor(world))
        expect(widestJump(notes)).toBeLessThanOrEqual(BOSS_RULES.reachFrets)
      }
    })
  }

  it('parcourt tout de même le manche au fil du combat', () => {
    const world = WORLDS.find((w) => w.tier === 4)!
    const level = getLevel(bossLevelIndex(world))
    const frets = new Set<number>()
    for (let seed = 1; seed <= 10; seed++) {
      createBossChart(level, STANDARD_TUNING, seeded(seed), 0, bossRulesFor(world)).forEach((n) =>
        frets.add(n.fret),
      )
    }
    expect(frets.size).toBe(level.frets.max - level.frets.min + 1)
  })
})

describe('cases distinctes (derniers paliers)', () => {
  for (const world of WORLDS) {
    const distinct = world.tier >= BOSS_RULES.distinctFretFromTier
    it(`palier ${world.tier} : ${distinct ? 'jamais' : 'parfois'} deux notes de suite sur la même case`, () => {
      const level = getLevel(bossLevelIndex(world))
      let same = 0
      for (let seed = 1; seed <= 20; seed++) {
        const notes = createBossChart(level, STANDARD_TUNING, seeded(seed), 0, bossRulesFor(world))
        same += notes.slice(1).filter((note, i) => note.fret === notes[i].fret).length
      }
      if (distinct) expect(same).toBe(0)
      else expect(same).toBeGreaterThan(0)
    })
  }
})

describe('notes bonus sur le temps (derniers paliers)', () => {
  const late = WORLDS.filter((w) => w.tier >= BOSS_RULES.bonus.onBeatFromTier)
  const early = WORLDS.filter((w) => w.tier < BOSS_RULES.bonus.onBeatFromTier)

  it('ne concerne que les paliers 6 et suivants', () => {
    expect(late.map((w) => w.tier)).toEqual([6, 7, 8])
    for (const world of early) expect(bossRulesFor(world).bonus.onBeat).toBeFalsy()
    for (const world of late) expect(bossRulesFor(world).bonus.onBeat).toBe(true)
  })

  for (const world of late) {
    it(`palier ${world.tier} : remplacent une note, sur la cadence, sans réduire la vie du boss`, () => {
      const rules = bossRulesFor(world)
      const level = getLevel(bossLevelIndex(world))
      const notes = createBossChart(level, STANDARD_TUNING, seeded(7), 0, rules)
      const bonuses = notes.filter((n) => n.bonus)
      expect(bonuses.length).toBeGreaterThan(0)
      // Toutes au même trajet, une toutes les `intervalMs`, bonus compris.
      notes.forEach((note, i) => {
        expect(note.hitAt - note.launchAt).toBe(rules.travelMs)
        expect(note.hitAt).toBe(rules.startDelayMs + rules.travelMs + i * rules.intervalMs)
      })
      for (const bonus of bonuses) {
        expect(bonus.onBeat).toBe(true)
        expect(bonus.holdMs).toBeUndefined()
        expect(windowOf(bonus)).toEqual(windowOf({}))
      }
      // Autant de notes du boss qu'avant : le combat peut toujours se finir.
      expect(notes.filter((n) => !n.bonus)).toHaveLength(bossChartLength(rules))
    })
  }

  it('se juge sans seconde chance : une fausse touche la consomme, sans rien coûter', () => {
    const notes: BossNote[] = [
      {
        id: 1,
        stringIndex: 0,
        fret: 5,
        pc: 9,
        launchAt: 0,
        hitAt: 1000,
        bonus: true,
        onBeat: true,
      },
      { id: 2, stringIndex: 0, fret: 7, pc: 11, launchAt: 500, hitAt: 1500 },
    ]
    let s = bossReducer(createBossState(), { type: 'start', now: 0, notes })
    s = bossReducer(s, { type: 'press', pc: 0, at: 1000 })
    expect(s.hits[0]?.judgement).toBe('wrong')
    expect(s.cursor).toBe(1)
    expect(s.life).toBe(BOSS_RULES.life.start)
  })
})
