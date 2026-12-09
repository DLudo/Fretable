import { describe, expect, it } from 'vitest'

import { BOSS_RULES, ITEM_RULES, LOOT_RULES } from '@/game/config'
import {
  applyBossLoot,
  blockedByHold,
  bossChartLength,
  bossInDanger,
  bossLootCandidates,
  bossReducer,
  bossRulesFor,
  createBossChart,
  createBossState,
  NO_BOSS_PERKS,
  placeBossLoot,
  planBossLoot,
  windowOf,
  type BossLootDrop,
  type BossNote,
  type BossPerks,
  type BossState,
} from '@/game/boss'
import type { ChartRules } from '@/game/boss/chart'
import { CONSUMABLES, type ConsumableId } from '@/game/items'
import { FULL_NECK_LEVEL, WORLDS } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'

const level = FULL_NECK_LEVEL
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const ALL: ConsumableId[] = CONSUMABLES.map((item) => item.id)

/** Partition d'essai : une note toutes les 4 s dès 5 s, alternant La et Do. */
const chart = (count: number, extra: Record<number, Partial<BossNote>> = {}): BossNote[] =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    stringIndex: 0,
    fret: 5,
    pc: (i % 2 === 0 ? 9 : 0) as PitchClass,
    launchAt: 1000 + i * 4000,
    hitAt: 5000 + i * 4000,
    ...extra[i],
  }))

const started = (notes: BossNote[], perks: Partial<BossPerks> = {}): BossState =>
  bossReducer(createBossState(), {
    type: 'start',
    now: 0,
    notes,
    perks: { ...NO_BOSS_PERKS, ...perks },
  })

/** Joue la i-ème note pile à l'heure, juste ou fausse. */
const hit = (s: BossState, i: number, correct = true) =>
  bossReducer(s, {
    type: 'press',
    pc: (correct ? s.notes[i].pc : (s.notes[i].pc + 1) % 12) as PitchClass,
    at: s.notes[i].hitAt,
  })

const STOCK = { partition: [{ stringIndex: 1, fret: 3 }], revealMs: 8000 }

describe('butin du boss : plan', () => {
  it('suit la règle des parties classiques, à la durée d’un combat sans faute', () => {
    // 30 notes du boss, une toutes les 2 s : une minute, soit de 1 à 2 consommables.
    const minute = (BOSS_RULES.bossLife * BOSS_RULES.intervalMs) / 120_000
    expect(minute).toBe(0.5)
    expect(planBossLoot(BOSS_RULES, ALL, () => 0)).toHaveLength(
      Math.max(1, Math.round(LOOT_RULES.perTwoMinutes.min * minute)),
    )
    expect(planBossLoot(BOSS_RULES, ALL, () => 0.999)).toHaveLength(
      Math.round(LOOT_RULES.perTwoMinutes.max * minute),
    )
    // Un monde plus rapide ne laisse le temps que d'un seul.
    const fast = bossRulesFor(WORLDS.at(-1)!)
    expect(fast.intervalMs).toBeLessThan(BOSS_RULES.intervalMs)
    for (let seed = 1; seed <= 50; seed++) {
      expect(planBossLoot(fast, ALL, seeded(seed)).length).toBeGreaterThanOrEqual(1)
    }
  })

  it('jamais sur la première note, ni sur celle qui abattrait le boss sans faute', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const drops = planBossLoot(BOSS_RULES, ALL, seeded(seed))
      expect(drops.length).toBeGreaterThanOrEqual(1)
      expect(drops.length).toBeLessThanOrEqual(LOOT_RULES.maxPerGame)
      for (const drop of drops) {
        expect(drop.at).toBeGreaterThanOrEqual(1)
        expect(drop.at).toBeLessThan(BOSS_RULES.bossLife - 1)
      }
      // Rangs croissants, consommables tous différents : aucun n'en rend un autre inutile.
      expect(drops.map((d) => d.at)).toEqual([...drops.map((d) => d.at)].sort((a, b) => a - b))
      expect(new Set(drops.map((d) => d.id)).size).toBe(drops.length)
    }
  })

  it('sans candidat, ne tire rien, et ne consomme pas le hasard', () => {
    let draws = 0
    expect(planBossLoot(BOSS_RULES, [], () => (draws++, 0.5))).toEqual([])
    expect(draws).toBe(0)
    expect(planBossLoot(BOSS_RULES, ['echo'], () => 0.999)).toEqual([
      { at: expect.any(Number), id: 'echo' },
    ])
  })

  it('ne propose que les consommables qui agiraient encore', () => {
    const perks: BossPerks = { ...NO_BOSS_PERKS, loot: STOCK }
    expect(bossLootCandidates(perks, ALL)).toEqual(ALL)
    // Sans case fragile connue, pas de partoche.
    expect(bossLootCandidates({ ...perks, loot: { ...STOCK, partition: [] } }, ALL)).not.toContain(
      'partition',
    )
    const active: BossPerks = {
      ...perks,
      scoreFactor: 3,
      partition: STOCK.partition,
      revive: true,
      revealMs: 8000,
      bonusChance: 2,
      echo: true,
    }
    expect(bossLootCandidates(active, ALL)).toEqual([])
    // Seule la réserve du butin compte (consommables activés exclus par l'écran).
    expect(bossLootCandidates(perks, ['beer'])).toEqual(['beer'])
  })
})

describe('butin du boss : sur la partition', () => {
  it('se pose sur la note du boss de son rang, ou la suivante qui peut le porter', () => {
    const notes = chart(8, {
      1: { bonus: true },
      3: { holdMs: 4000 },
    })
    // Rangs des notes du boss : 0, (bonus), 1, 2 (tenue), 3, 4, 5, 6.
    const drops: BossLootDrop[] = [
      { at: 1, id: 'beer' },
      { at: 2, id: 'echo' },
    ]
    const placed = placeBossLoot(notes, drops)
    expect(placed.map((n) => n.loot)).toEqual([
      undefined,
      undefined,
      'beer',
      undefined,
      'echo',
      undefined,
      undefined,
      undefined,
    ])
    // Reposé, il retombe aux mêmes places.
    expect(placeBossLoot(placed, drops)).toEqual(placed)
    expect(placeBossLoot(placed, []).some((n) => n.loot)).toBe(false)
  })

  it('accompagne la partition dès sa création, jamais sur une note bonus ni tenue', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const random = seeded(seed)
      const drops = planBossLoot(BOSS_RULES, ALL, random)
      const notes = createBossChart(level, STANDARD_TUNING, random, 0, BOSS_RULES, { loot: drops })
      const carried = notes.filter((n) => n.loot)
      expect(carried.map((n) => n.loot)).toEqual(drops.map((d) => d.id))
      expect(carried.every((n) => !n.bonus && !n.holdMs)).toBe(true)
    }
  })
})

describe('butin du boss : remporté', () => {
  it('frappée à temps, la note applique son consommable et l’annonce', () => {
    let s = started(chart(6, { 1: { loot: 'echo' } }))
    s = hit(s, 0)
    expect(s.perks.echo).toBe(false)
    s = hit(s, 1)
    expect(s.perks.echo).toBe(true)
    expect(s.lastHit).toMatchObject({ index: 1, loot: 'echo' })
    expect(s.reshapeDue).toBe(false)
  })

  it('manquée ou fausse, il est perdu', () => {
    const wrong = hit(started(chart(6, { 0: { loot: 'echo' } })), 0, false)
    expect(wrong.perks.echo).toBe(false)
    expect(wrong.lastHit?.loot).toBeUndefined()
    const missed = bossReducer(started(chart(6, { 0: { loot: 'pick' } })), {
      type: 'tick',
      at: 5000 + BOSS_RULES.windows.lateMs + 1,
    })
    expect(missed.hits[0]?.judgement).toBe('miss')
    expect(missed.perks.revive).toBe(false)
  })

  it('lampes : les réussites suivantes rapportent le triple, pas la note qui les portait', () => {
    let s = started(chart(6, { 0: { loot: 'lamps' } }))
    s = hit(s, 0)
    expect(s.lastHit?.points).toBe(BOSS_RULES.points.perfect)
    expect(s.perks.scoreFactor).toBe(ITEM_RULES.lamps.scoreMultiplier)
    s = hit(s, 1)
    expect(s.lastHit?.points).toBe(BOSS_RULES.points.perfect * ITEM_RULES.lamps.scoreMultiplier)
  })

  it('médiator neuf : il relève le joueur au K.O.', () => {
    let s = started(chart(40, { 0: { loot: 'pick' } }))
    s = hit(s, 0)
    expect(s.perks.revive).toBe(true)
    for (let i = 1; s.phase === 'playing' && !s.revived; i++) s = hit(s, i, false)
    expect(s).toMatchObject({ phase: 'playing', revived: true })
    expect(s.life).toBe(Math.round(BOSS_RULES.life.max * ITEM_RULES.pick.bossLifeShare))
  })

  it('cordes neuves : remportées en pleine vie basse, elles se déclenchent aussitôt', () => {
    let s = started(chart(40, { 30: { loot: 'strings' } }), { loot: STOCK })
    for (let i = 0; !bossInDanger(s); i++) s = hit(s, i, false)
    expect(s.revealUntil).toBeNull()
    s = { ...s, cursor: 30 }
    s = hit(s, 30)
    expect(s.perks.revealMs).toBe(STOCK.revealMs)
    expect(s.revealUntil).toBe(s.notes[30].hitAt + STOCK.revealMs)
  })

  it('bière et partoche : la partition à venir est à retailler', () => {
    const beer = hit(started(chart(6, { 0: { loot: 'beer' } })), 0)
    expect(beer.perks.bonusChance).toBe(ITEM_RULES.beer.triadChanceMultiplier)
    expect(beer.reshapeDue).toBe(true)
    const partition = hit(started(chart(6, { 0: { loot: 'partition' } }), { loot: STOCK }), 0)
    expect(partition.perks.partition).toEqual(STOCK.partition)
    expect(partition.reshapeDue).toBe(true)
  })

  it('retaillée, la partition remplace l’ancienne, sauf si celle-ci a changé depuis', () => {
    const s = hit(started(chart(6, { 0: { loot: 'beer' } })), 0)
    const longer = [...s.notes, ...chart(8).slice(6)]
    const stale = bossReducer(s, { type: 'reshape', base: chart(6), notes: longer })
    expect(stale).toBe(s)
    const next = bossReducer(s, { type: 'reshape', base: s.notes, notes: longer })
    expect(next.notes).toBe(longer)
    expect(next.hits).toHaveLength(8)
    expect(next.hits[0]).toEqual(s.hits[0])
    expect(next.holds).toHaveLength(8)
    expect(next.reshapeDue).toBe(false)
  })
})

/**
 * Notes gardées par une retaille à l'instant `at` : jusqu'à la dernière partie,
 * et jusqu'à la note de la cadence suivante (exclue).
 */
const keptLength = (notes: readonly BossNote[], at: number) => {
  const last = notes.findLastIndex((n) => n.launchAt <= at)
  const next = notes.findIndex((n, i) => i > last && (!n.bonus || n.onBeat))
  return next < 0 ? notes.length : next
}

describe('butin du boss : partition retaillée', () => {
  const rules: ChartRules = BOSS_RULES
  /** Une partition, puis la même retaillée à l'instant `at`, selon `options`. */
  const reshape = (
    seed: number,
    at: number,
    options: Parameters<typeof createBossChart>[5] = {},
    chartRules = rules,
  ) => {
    const random = seeded(seed)
    const drops = planBossLoot(chartRules, ALL, random)
    const before = createBossChart(level, STANDARD_TUNING, random, 0, chartRules, { loot: drops })
    const after = createBossChart(level, STANDARD_TUNING, random, at, chartRules, {
      ...options,
      loot: drops,
      from: { notes: before, at },
    })
    return { before, after, drops }
  }

  it('garde telles quelles les notes déjà parties, et tire à nouveau les suivantes', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const at = 9000 + seed * 137
      const { before, after } = reshape(seed, at)
      const kept = keptLength(before, at)
      expect(after.slice(0, kept)).toEqual(before.slice(0, kept))
      // Rien de neuf à l'écran : les nouvelles notes partent après la retaille.
      expect(after.slice(kept).every((n) => n.launchAt > at)).toBe(true)
      // Toujours de quoi finir le combat, au même calendrier.
      expect(after.filter((n) => !n.bonus).length).toBeGreaterThanOrEqual(bossChartLength(rules))
      after.forEach((note, i) => {
        expect(note.id).toBe(i + 1)
        expect(note.pc).toBe(pitchClassAt(STANDARD_TUNING, note.stringIndex, note.fret))
        if (i > 0) {
          expect(note.hitAt).toBeGreaterThan(after[i - 1].hitAt)
          expect(note.pc).not.toBe(after[i - 1].pc)
        }
      })
      const slots = after.filter((n) => !n.bonus)
      slots.slice(1).forEach((note, i) => {
        expect(note.launchAt - slots[i].launchAt).toBe(rules.intervalMs)
        expect(Math.abs(note.fret - slots[i].fret)).toBeLessThanOrEqual(rules.reachFrets)
      })
    }
  })

  it('reprend le butin des notes parties, et repose le reste sur les nouvelles', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { after, drops } = reshape(seed, 15_000)
      expect(after.filter((n) => n.loot).map((n) => n.loot)).toEqual(drops.map((d) => d.id))
    }
  })

  it('bière : des notes bonus plus fréquentes ; partoche : les nouvelles notes sur ses cases', () => {
    const at = 12_000
    const full = { ...rules, bonus: { ...rules.bonus, chance: 1 } }
    for (let seed = 1; seed <= 20; seed++) {
      const random = seeded(seed)
      const before = createBossChart(level, STANDARD_TUNING, random, 0, {
        ...rules,
        bonus: { ...rules.bonus, chance: 0 },
      })
      const beer = createBossChart(level, STANDARD_TUNING, random, at, full, {
        from: { notes: before, at },
      })
      const fresh = beer.slice(keptLength(before, at))
      const placed = fresh.filter((n) => n.bonus).length
      expect(placed).toBeGreaterThan(fresh.filter((n) => !n.bonus).length * 0.6)
      expect(beer.filter((n) => n.launchAt <= at).some((n) => n.bonus)).toBe(false)
    }
    const positions = [
      { stringIndex: 0, fret: 3 },
      { stringIndex: 1, fret: 4 },
      { stringIndex: 2, fret: 2 },
      { stringIndex: 3, fret: 5 },
      { stringIndex: 4, fret: 3 },
      { stringIndex: 5, fret: 1 },
    ]
    const { before, after } = reshape(3, at, { positions })
    const fresh = after.slice(keptLength(before, at)).filter((n) => !n.bonus)
    const inPartition = fresh.filter((n) => n.partition)
    expect(inPartition.length).toBeGreaterThan(fresh.length * 0.6)
    for (const note of inPartition) {
      expect(positions).toContainEqual({ stringIndex: note.stringIndex, fret: note.fret })
    }
    expect(before.some((n) => n.partition)).toBe(false)
  })

  it('suit une partition décalée par une reprise : rien ne part dans le passé', () => {
    const random = seeded(5)
    const notes = createBossChart(level, STANDARD_TUNING, random, 0)
    let s = bossReducer(createBossState(), { type: 'start', now: 0, notes })
    s = bossReducer(s, { type: 'suspend', at: 8000 })
    s = bossReducer(s, { type: 'resume', at: 30_000 })
    const at = 31_000
    const after = createBossChart(level, STANDARD_TUNING, random, at, rules, {
      from: { notes: s.notes, at },
    })
    const fresh = after.slice(keptLength(s.notes, at))
    expect(fresh.length).toBeGreaterThan(0)
    expect(fresh.every((n) => n.launchAt > at)).toBe(true)
  })

  it('ne demande ni la touche d’une note tenue, ni le couloir d’une note bonus', () => {
    const screen = (note: BossNote) => ({
      from: note.launchAt,
      until: Math.max(
        note.hitAt + windowOf(note).lateMs + rules.fadeMs,
        note.hitAt + (note.holdMs ?? 0),
      ),
    })
    const overlap = (a: BossNote, b: BossNote) =>
      screen(a).from < screen(b).until && screen(b).from < screen(a).until
    /** Notes de `fresh` qui montent dans le couloir d'une note tenue de `all`, pendant son maintien. */
    const holdLanes = (all: readonly BossNote[], fresh: readonly BossNote[]) =>
      all
        .filter((n) => n.holdMs)
        .flatMap((held) =>
          fresh.filter((o) => o !== held && o.fret === held.fret && overlap(held, o)),
        )
    const chancy = { ...rules, bonus: { ...rules.bonus, chance: 0.6 } }
    let reshaped = 0
    let drawn = 0
    for (let seed = 1; seed <= 150; seed++) {
      const at = 7000 + (seed % 9) * 1100
      const { before, after } = reshape(seed, at, {}, chancy)
      const kept = keptLength(before, at)
      const fresh = after.slice(kept)
      for (const held of after.filter((n) => n.holdMs)) {
        for (const other of fresh) {
          if (other === held) continue
          const keyBusy =
            other.hitAt >= held.hitAt - windowOf(held).earlyMs &&
            other.hitAt <= held.hitAt + rules.hold.durationMs + rules.hold.keyGapMs
          if (keyBusy) expect(blockedByHold(held.pc, other.pc)).toBe(false)
        }
      }
      // Le couloir d'une note bonus, déjà posée ou nouvelle, n'appartient qu'à elle.
      for (const bonus of after.filter((n) => n.bonus && !n.onBeat)) {
        const others = after.filter(
          (o) => o !== bonus && o.fret === bonus.fret && overlap(bonus, o),
        )
        expect(others.filter((o) => fresh.includes(o) || fresh.includes(bonus))).toEqual([])
      }
      // Celui d'une note tenue, faute de mieux à portée, pas plus souvent qu'à la création.
      reshaped += holdLanes(after, fresh).length
      drawn += holdLanes(before, before.slice(kept)).length
    }
    expect(reshaped).toBeLessThanOrEqual(Math.max(drawn, 10))
  })

  it('sans note à venir, ne change rien', () => {
    const notes = chart(3, { 1: { loot: 'echo' } })
    const after = createBossChart(level, STANDARD_TUNING, () => 0.5, 0, rules, {
      loot: [{ at: 1, id: 'echo' }],
      from: { notes, at: 100_000 },
    })
    expect(after).toEqual(notes)
  })

  it('applique les consommables qui façonnent la partition', () => {
    expect(applyBossLoot({ ...NO_BOSS_PERKS, loot: STOCK }, 'partition').partition).toEqual(
      STOCK.partition,
    )
    expect(applyBossLoot(NO_BOSS_PERKS, 'beer').bonusChance).toBe(
      ITEM_RULES.beer.triadChanceMultiplier,
    )
  })
})
