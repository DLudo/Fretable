import { describe, expect, it } from 'vitest'

import {
  blockedByHold,
  bossMultiplier,
  bossReducer,
  createBossChart,
  createBossState,
  nextBossEventAt,
  visibleBossNotes,
  windowOf,
  type BossNote,
  type BossState,
} from '@/game/boss'
import { BOSS_RULES } from '@/game/config'
import { FULL_NECK_LEVEL } from '@/game/levels/levels'
import { isSharp, type PitchClass } from '@/game/music/notes'
import { STANDARD_TUNING } from '@/game/music/tuning'

const { hold, life } = BOSS_RULES

/** Une note tenue (La, à 5 s), puis des notes ordinaires toutes les 2 s, sur d'autres touches. */
const notes: BossNote[] = [
  { id: 1, stringIndex: 0, fret: 5, pc: 9, launchAt: -1000, hitAt: 5000, holdMs: hold.durationMs },
  { id: 2, stringIndex: 1, fret: 3, pc: 0, launchAt: 1000, hitAt: 7000 },
  { id: 3, stringIndex: 2, fret: 2, pc: 4, launchAt: 3000, hitAt: 9000 },
  { id: 4, stringIndex: 3, fret: 7, pc: 2, launchAt: 5000, hitAt: 11000 },
]
const started = (): BossState => bossReducer(createBossState(), { type: 'start', now: 0, notes })
const press = (s: BossState, pc: PitchClass, at: number) =>
  bossReducer(s, { type: 'press', pc, at })
const release = (s: BossState, pc: PitchClass, at: number) =>
  bossReducer(s, { type: 'release', pc, at })
const holdEnd = 5000 + hold.durationMs

describe('notes tenues du boss : maintien', () => {
  it('commence sur une frappe réussie, et laisse jouer les notes suivantes en même temps', () => {
    let s = press(started(), 9, 5000)
    expect(s.hits[0]?.judgement).toBe('perfect')
    expect(s.holding).toEqual({ index: 0, pc: 9 })
    s = press(s, 0, 7000)
    expect(s.hits[1]?.judgement).toBe('perfect')
    expect(s.holding).toEqual({ index: 0, pc: 9 })
  })

  it('tenue jusqu’à son terme : des points multipliés par le combo, un peu de vie', () => {
    let s = press(started(), 9, 5000)
    s = press(s, 0, 7000)
    const before = s
    expect(nextBossEventAt(s)).toBe(Math.min(holdEnd, 9000 + windowOf(notes[2]).lateMs))
    s = bossReducer(s, { type: 'tick', at: holdEnd })
    expect(s.holding).toBeNull()
    expect(s.holds[0]).toEqual({
      result: 'held',
      at: holdEnd,
      points: hold.points * bossMultiplier(before.combo),
    })
    expect(s.score).toBe(before.score + hold.points * bossMultiplier(before.combo))
    expect(s.life).toBe(Math.min(life.max, before.life + hold.heal))
    // Relâcher ensuite ne change plus rien.
    expect(release(s, 9, holdEnd + 100)).toEqual(s)
  })

  it('compte pour tenue relâchée à peine avant son terme', () => {
    const s = release(press(started(), 9, 5000), 9, holdEnd - hold.releaseGraceMs + 10)
    expect(s.holds[0]?.result).toBe('held')
  })

  it('lâchée trop tôt : un raté de vie, et le combo rompu', () => {
    let s = press(started(), 9, 5000)
    expect(s.combo).toBe(1)
    s = release(s, 9, 6000)
    expect(s.holds[0]).toEqual({ result: 'dropped', at: 6000, points: 0 })
    expect(s.life).toBe(Math.min(life.max, life.start + life.heal.perfect) - life.miss)
    expect(s.combo).toBe(0)
    expect(s.holding).toBeNull()
  })

  it('ignore le relâchement d’une autre touche', () => {
    const s = release(press(started(), 9, 5000), 0, 6000)
    expect(s.holding).toEqual({ index: 0, pc: 9 })
  })

  it('ne commence pas sur une frappe manquée ou fausse', () => {
    expect(bossReducer(started(), { type: 'tick', at: 6000 }).holding).toBeNull()
    expect(press(started(), 2, 5000).holding).toBeNull()
  })

  it('compte pour tenue quand le combat se suspend', () => {
    const s = bossReducer(press(started(), 9, 5000), { type: 'suspend', at: 6000 })
    expect(s.holds[0]?.result).toBe('held')
    expect(s.holding).toBeNull()
  })

  it('reste à l’écran tout le maintien, puis le temps de son issue', () => {
    let s = press(started(), 9, 5000)
    const shownAt = (state: BossState, now: number) =>
      visibleBossNotes(state, now).find((v) => v.note.id === 1)
    expect(shownAt(s, 8000)?.hold).toEqual({ active: true, outcome: null })
    s = bossReducer(s, { type: 'tick', at: holdEnd })
    expect(shownAt(s, holdEnd + 100)?.hold?.outcome?.result).toBe('held')
    expect(shownAt(s, holdEnd + BOSS_RULES.fadeMs + 100)).toBeUndefined()
  })
})

describe('notes tenues du boss : partition', () => {
  let seed = 11
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const chart = createBossChart(FULL_NECK_LEVEL, STANDARD_TUNING, random, 0)
  const holds = chart.filter((note) => note.holdMs)

  it('tient environ une note du boss sur cinq, jamais deux à la fois', () => {
    expect(hold).toMatchObject({ chance: 0.2, durationMs: 4000 })
    expect(holds.length).toBeGreaterThan(4)
    expect(holds.every((note) => !note.bonus && note.holdMs === hold.durationMs)).toBe(true)
    // Jamais un dièse : au clavier, Maj tenue changerait les autres notes en dièses.
    expect(holds.every((note) => !isSharp(note.pc))).toBe(true)
    for (let i = 1; i < holds.length; i++) {
      expect(holds[i].hitAt).toBeGreaterThan(holds[i - 1].hitAt + hold.durationMs + hold.keyGapMs)
    }
  })

  it('ne demande jamais la touche tenue ni son dièse, ni ne monte dans son couloir, pendant le maintien', () => {
    const screen = (note: BossNote) => ({
      from: note.launchAt,
      until: Math.max(
        note.hitAt + windowOf(note).lateMs + BOSS_RULES.fadeMs,
        note.hitAt + (note.holdMs ?? 0),
      ),
    })
    for (const held of holds) {
      const span = screen(held)
      for (const other of chart) {
        if (other === held) continue
        const keyBusy =
          other.hitAt >= held.hitAt - windowOf(held).earlyMs &&
          other.hitAt <= held.hitAt + hold.durationMs + hold.keyGapMs
        // Ni sa touche, ni son dièse (Do tenu : pas de Do♯, Maj + la même touche).
        if (keyBusy) expect(blockedByHold(held.pc, other.pc)).toBe(false)
        const o = screen(other)
        if (o.from < span.until && span.from < o.until) expect(other.fret).not.toBe(held.fret)
      }
    }
  })
})

describe('notes tenues du boss : dièse de la note tenue', () => {
  it('bloque la note tenue et le dièse de la même lettre, rien d’autre', () => {
    expect(blockedByHold(0, 0)).toBe(true) // Do
    expect(blockedByHold(0, 1)).toBe(true) // Do♯
    expect(blockedByHold(0, 11)).toBe(false) // Si
    expect(blockedByHold(0, 2)).toBe(false) // Ré
    expect(blockedByHold(4, 5)).toBe(false) // Mi tenu : Fa reste jouable
    expect(blockedByHold(5, 6)).toBe(true) // Fa tenu : pas de Fa♯
  })

  it('ne tire jamais le dièse d’une note tenue pendant son maintien, sur de nombreuses parties', () => {
    for (let start = 1; start <= 200; start++) {
      let seed = start
      const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
      const chart = createBossChart(FULL_NECK_LEVEL, STANDARD_TUNING, random, 0)
      for (const held of chart.filter((note) => note.holdMs)) {
        for (const other of chart) {
          if (other === held) continue
          const keyBusy =
            other.hitAt >= held.hitAt - windowOf(held).earlyMs &&
            other.hitAt <= held.hitAt + hold.durationMs + hold.keyGapMs
          if (keyBusy) expect(blockedByHold(held.pc, other.pc)).toBe(false)
        }
      }
    }
  })
})
