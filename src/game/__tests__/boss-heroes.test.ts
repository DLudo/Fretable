import { describe, expect, it } from 'vitest'

import { BOSS_RULES, HERO_RULES, ITEM_RULES } from '@/game/config'
import {
  bossHeroFactor,
  bossReducer,
  createBossChart,
  createBossState,
  NO_BOSS_PERKS,
  type BossNote,
  type BossPerks,
  type BossState,
} from '@/game/boss'
import type { FretPosition } from '@/game/engine/types'
import { actsOnBoss, BOSS_HEROES, bossHeroPerksFor, HEROES, type HeroId } from '@/game/heroes'
import { FULL_NECK_LEVEL } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { STANDARD_TUNING } from '@/game/music/tuning'
import { EMPTY_STATS } from '@/game/stats'

const level = FULL_NECK_LEVEL
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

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

/** Joue la i-ème note juste, à `offset` ms de l'instant parfait. */
const hit = (s: BossState, i: number, offset = 0) =>
  bossReducer(s, { type: 'press', pc: s.notes[i].pc, at: s.notes[i].hitAt + offset })

const points = (judgement: 'perfect' | 'great' | 'good') => BOSS_RULES.points[judgement]
// Une frappe jugée « Bien » : au-delà de `greatMs`, dans la fenêtre.
const GOOD_OFFSET = BOSS_RULES.windows.greatMs + 20

/** Douze cases fragiles, réparties sur tout le manche. */
const FOCUS: FretPosition[] = Array.from({ length: 12 }, (_, i) => ({
  stringIndex: i % 6,
  fret: 1 + ((i * 5) % 12),
}))
const onFocus = (note: Pick<BossNote, 'stringIndex' | 'fret'>) =>
  FOCUS.some((p) => p.stringIndex === note.stringIndex && p.fret === note.fret)

const heroChart = (id: HeroId, seed: number, positions?: FretPosition[]) =>
  createBossChart(level, STANDARD_TUNING, seeded(seed), 0, BOSS_RULES, {
    positions,
    hero: { id, focus: FOCUS },
  })

describe('héros contre le boss : qui agit', () => {
  it('quatre héros agissent au boss, les quatre autres n’y ont pas d’équivalent', () => {
    expect(BOSS_HEROES).toEqual([
      'hope-smasher',
      'eater-of-sanity',
      'nightmares-bearer',
      'mentor-of-satan',
    ])
    for (const hero of HEROES) expect(actsOnBoss(hero.id)).toBe(hero.boss !== null)
  })

  it('un héros sans effet au boss y entre comme « aucun héros »', () => {
    for (const id of [
      'nail-butcher',
      'aura-crusher',
      'flesh-sacrificer',
      'malignant-monstrosity',
    ] as const) {
      expect(bossHeroPerksFor(id, level, EMPTY_STATS)).toEqual({ hero: 'none', heroFocus: [] })
    }
    expect(bossHeroPerksFor('eater-of-sanity', level, EMPTY_STATS)).toEqual({
      hero: 'eater-of-sanity',
      heroFocus: [],
    })
    // Cases fragiles : les douze du mode classique, sur le manche du boss.
    for (const id of ['hope-smasher', 'nightmares-bearer', 'mentor-of-satan'] as const) {
      const perks = bossHeroPerksFor(id, level, EMPTY_STATS, seeded(1))
      expect(perks.hero).toBe(id)
      expect(perks.heroFocus).toHaveLength(12)
    }
  })
})

describe('héros contre le boss : points', () => {
  it('facteur de chaque héros, selon la note et le jugement', () => {
    const plain = {}
    expect(bossHeroFactor({ hero: 'none' }, plain, 'perfect')).toBe(1)
    expect(bossHeroFactor({ hero: 'nail-butcher' }, plain, 'perfect')).toBe(1)
    expect(bossHeroFactor({ hero: 'hope-smasher' }, plain, 'perfect')).toBe(1)
    expect(bossHeroFactor({ hero: 'hope-smasher' }, { hinted: true }, 'perfect')).toBe(
      HERO_RULES.hopeSmasher.scoreFactor,
    )
    expect(bossHeroFactor({ hero: 'eater-of-sanity' }, plain, 'perfect')).toBe(
      HERO_RULES.eaterOfSanity.scoreFactor,
    )
    expect(bossHeroFactor({ hero: 'eater-of-sanity' }, plain, 'great')).toBe(
      HERO_RULES.eaterOfSanity.scoreFactor,
    )
    expect(bossHeroFactor({ hero: 'eater-of-sanity' }, plain, 'good')).toBe(0)
    expect(bossHeroFactor({ hero: 'eater-of-sanity' }, { bonus: true }, 'perfect')).toBe(
      HERO_RULES.eaterOfSanity.scoreFactor,
    )
    expect(bossHeroFactor({ hero: 'nightmares-bearer' }, plain, 'perfect')).toBe(1)
    expect(bossHeroFactor({ hero: 'nightmares-bearer' }, { nightmare: true }, 'good')).toBe(
      HERO_RULES.nightmaresBearer.scoreFactor,
    )
    expect(bossHeroFactor({ hero: 'mentor-of-satan' }, plain, 'good')).toBe(
      HERO_RULES.mentorOfSatan.scoreFactor,
    )
    expect(bossHeroFactor({ hero: 'mentor-of-satan' }, { bonus: true }, 'perfect')).toBe(1)
  })

  it('Eater of Sanity : ×1,3, mais une frappe « Bien » ne vaut rien et blesse quand même le boss', () => {
    const notes = chart(4)
    let s = hit(started(notes, { hero: 'eater-of-sanity' }), 0)
    expect(s.score).toBeCloseTo(points('perfect') * HERO_RULES.eaterOfSanity.scoreFactor)
    s = hit(s, 1, GOOD_OFFSET)
    expect(s.lastHit?.judgement).toBe('good')
    expect(s.lastHit?.points).toBe(0)
    expect(s.bossLife).toBe(BOSS_RULES.bossLife - 2)
    expect(s.combo).toBe(2)
  })

  it('Eater of Sanity : une note tenue jusqu’au bout rapporte aussi plus', () => {
    const holdMs = BOSS_RULES.hold.durationMs
    const notes = chart(3, { 0: { holdMs } })
    const held = (hero: HeroId) => {
      const s = hit(started(notes, { hero }), 0)
      return bossReducer(s, { type: 'tick', at: notes[0].hitAt + holdMs }).holds[0]
    }
    expect(held('none')?.result).toBe('held')
    expect(held('eater-of-sanity')?.points).toBeCloseTo(
      held('none')!.points * HERO_RULES.eaterOfSanity.scoreFactor,
    )
    expect(held('mentor-of-satan')?.points).toBe(held('none')?.points)
  })

  it('Hope Smasher, Nightmares Bearer, Mentor of Satan : par-dessus combo, partoche et lampes', () => {
    const notes = chart(2, { 0: { hinted: true, nightmare: true, partition: true } })
    const first = (perks: Partial<BossPerks>) => hit(started(notes, perks), 0).lastHit!.points
    const partition = points('perfect') * ITEM_RULES.partition.multiplier
    expect(first({})).toBe(partition)
    expect(first({ hero: 'hope-smasher' })).toBeCloseTo(
      partition * HERO_RULES.hopeSmasher.scoreFactor,
    )
    expect(first({ hero: 'nightmares-bearer', scoreFactor: 2 })).toBeCloseTo(
      partition * 2 * HERO_RULES.nightmaresBearer.scoreFactor,
    )
    expect(first({ hero: 'mentor-of-satan' })).toBe(
      partition * HERO_RULES.mentorOfSatan.scoreFactor,
    )
    // Sans marque, Hope Smasher et Nightmares Bearer laissent la note telle quelle.
    const plain = hit(started(notes, { hero: 'hope-smasher' }), 1, 0)
    expect(plain.hits[1]?.points).toBe(points('perfect'))
  })
})

describe('héros contre le boss : partition', () => {
  it('sans héros, la partition ne bouge pas (même hasard, mêmes notes)', () => {
    const bare = createBossChart(level, STANDARD_TUNING, seeded(7), 0)
    expect(heroChart('none', 7)).toEqual(bare)
    // Eater of Sanity ne touche qu'aux points.
    expect(heroChart('eater-of-sanity', 7)).toEqual(bare)
    expect(bare.some((n) => n.hinted || n.nightmare)).toBe(false)
  })

  it('Mentor of Satan : seules les cases fragiles sortent ; la partoche garde la main', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const regular = heroChart('mentor-of-satan', seed).filter((n) => !n.bonus)
      // Presque toutes (une note tenue peut en déplacer une voisine).
      expect(regular.filter(onFocus).length).toBeGreaterThan(regular.length * 0.8)
    }
    // Douze autres cases, aucune fragile : la partoche décide seule du tirage.
    const partoche = FOCUS.map((p) => ({ ...p, stringIndex: (p.stringIndex + 3) % 6 }))
    expect(partoche.some(onFocus)).toBe(false)
    const regular = heroChart('mentor-of-satan', 3, partoche).filter((n) => !n.bonus)
    expect(regular.filter((n) => n.partition).length).toBeGreaterThan(regular.length * 0.8)
    expect(regular.filter(onFocus).length).toBeLessThan(regular.length * 0.1)
  })

  it('Nightmares Bearer : ses cases fragiles sortent plus souvent, nimbées', () => {
    let withHero = 0
    let without = 0
    for (let seed = 1; seed <= 40; seed++) {
      const notes = heroChart('nightmares-bearer', seed).filter((n) => !n.bonus)
      // Nimbées : exactement les notes du boss tombées sur ses cases.
      for (const note of notes) expect(note.nightmare === true).toBe(onFocus(note))
      withHero += notes.filter(onFocus).length / notes.length
      const bare = createBossChart(level, STANDARD_TUNING, seeded(seed), 0).filter((n) => !n.bonus)
      without += bare.filter(onFocus).length / bare.length
    }
    expect(withHero).toBeGreaterThan(without * 1.4)
    // Jamais une note bonus.
    const all = heroChart('nightmares-bearer', 2)
    expect(all.filter((n) => n.bonus).every((n) => !n.nightmare)).toBe(true)
  })

  it('Hope Smasher : une part des notes sur ses cases fragiles est révélée, jamais ailleurs', () => {
    let focused = 0
    let hinted = 0
    for (let seed = 1; seed <= 40; seed++) {
      const notes = heroChart('hope-smasher', seed)
      for (const note of notes) {
        if (note.hinted) expect(onFocus(note) && !note.bonus).toBe(true)
        expect(note.nightmare).toBeUndefined()
      }
      focused += notes.filter((n) => !n.bonus && onFocus(n)).length
      hinted += notes.filter((n) => n.hinted).length
    }
    expect(focused).toBeGreaterThan(0)
    expect(hinted / focused).toBeGreaterThan(HERO_RULES.hopeSmasher.chance - 0.15)
    expect(hinted / focused).toBeLessThan(HERO_RULES.hopeSmasher.chance + 0.15)
  })

  it('retaillée en plein combat, la partition garde les marques du héros', () => {
    const notes = heroChart('nightmares-bearer', 4)
    const at = notes[10].launchAt + 1
    const reshaped = createBossChart(level, STANDARD_TUNING, seeded(9), at, BOSS_RULES, {
      from: { notes, at },
      hero: { id: 'nightmares-bearer', focus: FOCUS },
    })
    for (const note of reshaped.filter((n) => !n.bonus)) {
      expect(note.nightmare === true).toBe(onFocus(note))
    }
  })
})
