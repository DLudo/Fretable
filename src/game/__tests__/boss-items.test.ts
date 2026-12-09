import { describe, expect, it } from 'vitest'

import { BOSS_RULES, GAME_FEEL, ITEM_RULES } from '@/game/config'
import {
  bossChartLength,
  bossInDanger,
  bossReducer,
  createBossChart,
  createBossState,
  NO_BOSS_PERKS,
  type BossNote,
  type BossPerks,
  type BossState,
} from '@/game/boss'
import { FULL_NECK_LEVEL } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { STANDARD_TUNING } from '@/game/music/tuning'

/** Partition d'essai : une note toutes les 4 s dès 5 s, sur la touche `pc`. */
const chart = (pcs: PitchClass[], extra: Partial<BossNote> = {}): BossNote[] =>
  pcs.map((pc, i) => ({
    id: i + 1,
    stringIndex: 0,
    fret: 5,
    pc,
    launchAt: 1000 + i * 4000,
    hitAt: 5000 + i * 4000,
    ...extra,
  }))

const started = (pcs: PitchClass[], perks: Partial<BossPerks> = {}, extra = {}): BossState =>
  bossReducer(createBossState(), {
    type: 'start',
    now: 0,
    notes: chart(pcs, extra),
    perks: { ...NO_BOSS_PERKS, ...perks },
  })

/** Joue la i-ème note pile à l'heure, juste ou fausse. */
const hit = (s: BossState, i: number, correct = true) =>
  bossReducer(s, {
    type: 'press',
    pc: (correct ? s.notes[i].pc : (s.notes[i].pc + 1) % 12) as PitchClass,
    at: 5000 + i * 4000,
  })

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

describe('consommables contre le boss', () => {
  const pcs = Array.from({ length: 20 }, (_, i) => ((i % 2) * 2) as PitchClass)
  const trigger = BOSS_RULES.combo.triggerCount

  it('pédale d’écho : un échec isolé ne rompt pas le combo, deux d’affilée si', () => {
    const play = (perks: Partial<BossPerks>, answers: boolean[]) =>
      answers.reduce((s, correct, i) => hit(s, i, correct), started(pcs, perks))
    const run = [...Array.from({ length: trigger }, () => true), false]
    expect(play({}, run).combo).toBe(0)
    const echoed = play({ echo: true }, run)
    expect(echoed).toMatchObject({ combo: trigger, echoHeld: true })
    // La réussite suivante profite toujours du combo.
    const after = hit(echoed, trigger + 1)
    expect(after.lastHit?.multiplier).toBe(BOSS_RULES.combo.multiplier)
    expect(after.echoHeld).toBe(false)
    expect(play({ echo: true }, [...run, false]).combo).toBe(0)
  })

  it('médiator neuf : au K.O., le joueur se relève avec la moitié de sa vie, une fois', () => {
    let s = { ...started(pcs, { revive: true }), life: 5 }
    s = hit(s, 0, false)
    expect(s).toMatchObject({ phase: 'playing', revived: true })
    expect(s.life).toBe(BOSS_RULES.life.max * ITEM_RULES.pick.bossLifeShare)
    expect(s.revival?.at).toBe(5000)
    s = { ...s, life: 5 }
    s = hit(s, 1, false)
    expect(s.phase).toBe('lost')
    // Sans lui, K.O. tout de suite.
    expect(hit({ ...started(pcs), life: 5 }, 0, false).phase).toBe('lost')
  })

  it('médiator neuf : la partition s’allonge de ce qu’il permet d’encaisser', () => {
    const extra = BOSS_RULES.life.max * ITEM_RULES.pick.bossLifeShare
    expect(bossChartLength(BOSS_RULES, extra)).toBeGreaterThan(bossChartLength())
    const notes = createBossChart(FULL_NECK_LEVEL, STANDARD_TUNING, seeded(3), 0, BOSS_RULES, {
      extraLife: extra,
    })
    expect(notes.filter((n) => !n.bonus)).toHaveLength(bossChartLength(BOSS_RULES, extra))
  })

  it('partoche : ses notes valent au moins double, sans s’ajouter au combo', () => {
    const s = hit(started(pcs, {}, { partition: true }), 0)
    expect(s.lastHit?.multiplier).toBe(ITEM_RULES.partition.multiplier)
    // Douze cases, comme la partoche.
    const positions = Array.from({ length: ITEM_RULES.partition.notes }, (_, i) => ({
      stringIndex: i % 6,
      fret: 1 + ((i * 5) % 12),
    }))
    const notes = createBossChart(FULL_NECK_LEVEL, STANDARD_TUNING, seeded(5), 0, BOSS_RULES, {
      positions,
    })
    const regular = notes.filter((n) => !n.bonus)
    // Presque toutes restent sur ses cases (une note tenue peut en déplacer une voisine).
    expect(regular.filter((n) => n.partition).length).toBeGreaterThan(regular.length * 0.8)
    for (const note of regular.filter((n) => n.partition)) {
      expect(positions).toContainEqual({ stringIndex: note.stringIndex, fret: note.fret })
    }
  })

  it('bière : davantage de notes bonus', () => {
    const bonuses = (chance: number) =>
      createBossChart(FULL_NECK_LEVEL, STANDARD_TUNING, seeded(11), 0, {
        ...BOSS_RULES,
        bonus: { ...BOSS_RULES.bonus, chance },
      }).filter((n) => n.bonus).length
    expect(bonuses(BOSS_RULES.bonus.chance * 2)).toBeGreaterThan(
      bonuses(BOSS_RULES.bonus.chance) * 1.4,
    )
  })

  it('cordes neuves : les noms tiennent 5 s dès que la vie devient basse, une fois, suspension comprise', () => {
    const revealMs = ITEM_RULES.strings.revealMs
    // Erreurs jusqu'à passer sous le quart de la vie : le liseré rouge s'allume.
    const fall = (perks: Partial<BossPerks>) => {
      let s = started(pcs, perks)
      let i = 0
      while (!bossInDanger(s)) s = hit(s, i++, false)
      return { s, at: 5000 + (i - 1) * 4000 }
    }
    const waiting = started(pcs, { revealMs })
    expect(waiting.revealUntil).toBeNull()
    expect(hit(waiting, 0, false).revealUntil).toBeNull()
    const { s, at } = fall({ revealMs })
    expect(s.life / BOSS_RULES.life.max).toBeLessThanOrEqual(GAME_FEEL.bossLowLifeRatio)
    expect(s.revealUntil).toBe(at + revealMs)
    expect(fall({}).s.revealUntil).toBeNull()
    // Une seule fois : une nouvelle erreur ne la relance pas.
    const index = (at - 5000) / 4000 + 1
    expect(hit(s, index, false).revealUntil).toBe(s.revealUntil)
    const suspended = bossReducer(s, { type: 'suspend', at: at + 1000 })
    const back = bossReducer(suspended, { type: 'resume', at: at + 6000 })
    expect(back.revealUntil).toBeGreaterThanOrEqual(s.revealUntil! + 5000)
  })
})
