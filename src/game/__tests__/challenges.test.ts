import { afterEach, describe, expect, it } from 'vitest'

import { BOSS_RULES } from '@/game/config'
import { bossReducer, bossRulesFor, createBossChart, createBossState } from '@/game/boss'
import {
  beatenCount,
  beatMsOf,
  CHALLENGE_GRADES,
  challengeBeaten,
  challengeBossLife,
  challengeById,
  challengeHoldMs,
  challengeIntervalMs,
  challengeLevel,
  challengeRules,
  CHALLENGES,
  challengesUnlocked,
  MAX_CHALLENGE_LEVEL,
  MUSIC_STYLES,
  NO_CHALLENGE_RECORDS,
  parseChallengeRecords,
  readChallengesUnlocked,
  recordChallengeWin,
  resetChallengeRecords,
  unlockChallengesForTesting,
} from '@/game/challenges'
import { HEROES } from '@/game/heroes'
import { TIERS, WORLDS } from '@/game/levels/levels'
import { isSharp } from '@/game/music/notes'
import { STANDARD_TUNING } from '@/game/music/tuning'
import { bossBeaten, EMPTY_PROGRESS, readProgress, recordBossWin } from '@/game/progress'

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

const chartOf = (id: Parameters<typeof challengeById>[0], seed = 3) => {
  const challenge = challengeById(id)
  const rules = challengeRules(challenge)
  return {
    challenge,
    rules,
    notes: createBossChart(challengeLevel(challenge), STANDARD_TUNING, seeded(seed), 0, rules),
  }
}

/** Notes de la cadence : celles du boss, et les notes bonus sur le temps. */
const isSlot = (note: { bonus?: true; onBeat?: true }) => !note.bonus || note.onBeat === true

describe('mode Challenges : catalogue', () => {
  it('range ses boss du plus abordable au plus redoutable, chacun avec sa difficulté et son intensité', () => {
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(CHALLENGES.length)
    expect(CHALLENGES.length).toBeGreaterThanOrEqual(8)
    for (let i = 1; i < CHALLENGES.length; i++) {
      const [before, after] = [CHALLENGES[i - 1], CHALLENGES[i]]
      expect(CHALLENGE_GRADES[after.grade].rank).toBeGreaterThanOrEqual(
        CHALLENGE_GRADES[before.grade].rank,
      )
      expect(after.level).toBeGreaterThanOrEqual(before.level)
    }
    for (const challenge of CHALLENGES) {
      expect(challenge.level).toBeGreaterThanOrEqual(1)
      expect(challenge.level).toBeLessThanOrEqual(MAX_CHALLENGE_LEVEL)
      expect(challenge.description.length).toBeGreaterThan(40)
      expect(challenge.epithet.length).toBeGreaterThan(0)
    }
    // Toutes les difficultés sont représentées.
    expect(new Set(CHALLENGES.map((c) => c.grade))).toEqual(new Set(Object.keys(CHALLENGE_GRADES)))
  })

  it('donne à chaque boss une musique différente : titre, style, tempo', () => {
    expect(new Set(CHALLENGES.map((c) => c.song.title)).size).toBe(CHALLENGES.length)
    expect(new Set(CHALLENGES.map((c) => c.song.style)).size).toBe(CHALLENGES.length)
    for (const { song } of CHALLENGES) {
      expect(MUSIC_STYLES[song.style]).toBeTruthy()
      expect(song.bpm).toBeGreaterThanOrEqual(60)
      expect(song.bpm).toBeLessThanOrEqual(200)
      expect(song.progression.length).toBeGreaterThan(0)
    }
  })

  it('reprend les boss des anciens paliers 7 et 8, qui rallient toujours leur héros', () => {
    for (const tier of [7, 8]) {
      const hero = HEROES.find((h) => h.tier === tier)!
      const holders = CHALLENGES.filter((c) => c.heroTier === tier)
      expect(holders.map((c) => c.name)).toEqual([hero.name])
    }
    // Leurs cadences d'antan : 0,63 s et 0,44 s par note.
    expect(challengeIntervalMs(challengeById('malignant-monstrosity'))).toBe(625)
    expect(Math.round(challengeIntervalMs(challengeById('mentor-of-satan')))).toBe(438)
  })

  it('va, au-delà de « Normal », au moins aussi vite que le boss du dernier palier', () => {
    const last = bossRulesFor(WORLDS.find((world) => world.tier === TIERS)!).intervalMs
    for (const challenge of CHALLENGES.filter((c) => c.grade !== 'normal')) {
      expect(challengeIntervalMs(challenge)).toBeLessThan(last)
    }
  })
})

describe('mode Challenges : déblocage et records', () => {
  afterEach(() => resetChallengeRecords())

  it('s’ouvre quand tombe le boss du dernier palier, et pas avant', () => {
    expect(challengesUnlocked(EMPTY_PROGRESS)).toBe(false)
    expect(challengesUnlocked(recordBossWin(EMPTY_PROGRESS, TIERS - 1, 3))).toBe(false)
    expect(challengesUnlocked(recordBossWin(EMPTY_PROGRESS, TIERS, 1))).toBe(true)
  })

  it('s’ouvre aussi pour les essais, sans compter le boss du dernier palier vaincu', () => {
    expect(readChallengesUnlocked()).toBe(false)
    unlockChallengesForTesting()
    expect(readChallengesUnlocked()).toBe(true)
    expect(bossBeaten(readProgress(), TIERS)).toBe(false)
    resetChallengeRecords()
    expect(readChallengesUnlocked()).toBe(false)
  })

  it('retient, pour chaque challenge vaincu, ses meilleures étoiles, son meilleur score et sa meilleure série', () => {
    let records = NO_CHALLENGE_RECORDS
    expect(challengeBeaten(records, 'sludge-leviathan')).toBe(false)
    records = recordChallengeWin(records, 'sludge-leviathan', {
      stars: 2,
      score: 50_000,
      combo: 30,
    })
    records = recordChallengeWin(records, 'sludge-leviathan', {
      stars: 3,
      score: 40_000,
      combo: 12,
    })
    expect(records['sludge-leviathan']).toEqual({ stars: 3, score: 50_000, combo: 30 })
    expect(challengeBeaten(records, 'sludge-leviathan')).toBe(true)
    expect(beatenCount(records)).toBe(1)
    // Rien de mieux : les records restent les mêmes.
    expect(recordChallengeWin(records, 'sludge-leviathan', { stars: 1, score: 10, combo: 1 })).toBe(
      records,
    )
  })

  it('relit ses records en écartant les challenges inconnus et les valeurs illisibles', () => {
    const raw = JSON.stringify({
      'rust-hierophant': { stars: 2, score: 1234.4, combo: 9 },
      'carrion-rider': { stars: 0, score: 10 },
      'mystery-boss': { stars: 3, score: 1, combo: 1 },
      'spine-twister': { stars: 3, score: 'beaucoup' },
    })
    expect(parseChallengeRecords(raw)).toEqual({
      'rust-hierophant': { stars: 2, score: 1234, combo: 9 },
      'spine-twister': { stars: 3, score: 0, combo: 0 },
    })
    expect(parseChallengeRecords('pas du json')).toBe(NO_CHALLENGE_RECORDS)
    expect(parseChallengeRecords(null)).toBe(NO_CHALLENGE_RECORDS)
  })
})

describe('mode Challenges : partitions', () => {
  for (const challenge of CHALLENGES) {
    it(`${challenge.name} : chaque note tombe sur un temps de sa musique (${challenge.song.bpm} BPM)`, () => {
      const { rules, notes } = chartOf(challenge.id)
      const beat = beatMsOf(challenge)
      const first = notes.find(isSlot)!.hitAt
      for (const note of notes) {
        const beats = (note.hitAt - first) / beat
        expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-6)
      }
      // La cadence : un nombre entier de temps entre deux notes, sans dérive.
      const slots = notes.filter(isSlot)
      slots.forEach((note, i) => {
        expect(note.hitAt - first).toBeCloseTo(i * rules.intervalMs, 6)
      })
    })

    it(`${challenge.name} : reste sur son terrain`, () => {
      const { notes } = chartOf(challenge.id, 11)
      const { strings, frets, naturalsOnly } = challenge.terrain
      for (const note of notes) {
        expect(strings).toContain(note.stringIndex)
        expect(note.fret).toBeGreaterThanOrEqual(frets.min)
        expect(note.fret).toBeLessThanOrEqual(frets.max)
        if (naturalsOnly) expect(isSharp(note.pc)).toBe(false)
      }
    })

    it(`${challenge.name} : un combat sans faute dure environ ${challenge.flawlessSeconds} s`, () => {
      const { rules, notes } = chartOf(challenge.id, 5)
      const life = challengeBossLife(challenge)
      expect(rules.bossLife).toBe(life)
      expect(life).toBeGreaterThanOrEqual(BOSS_RULES.bossLife)
      // La note qui l'abat : la `life`-ième note du boss, toutes les autres réussies.
      const bossNotes = notes.filter((note) => !note.bonus)
      expect(bossNotes.length).toBeGreaterThanOrEqual(life)
      const duration = bossNotes[life - 1].hitAt - bossNotes[0].hitAt + rules.intervalMs
      expect(duration / 1000).toBeGreaterThan(challenge.flawlessSeconds * 0.8)
      expect(duration / 1000).toBeLessThan(challenge.flawlessSeconds * 1.25)
    })
  }

  it('tient ses notes le temps voulu, en temps de la musique', () => {
    const { notes } = chartOf('hymn-strangler')
    const held = notes.filter((note) => note.holdMs)
    expect(held.length).toBeGreaterThan(10)
    // Une mesure entière à 160 BPM : 1,5 s.
    for (const note of held) expect(note.holdMs).toBe(1500)
    expect(challengeHoldMs(challengeById('hymn-strangler'))).toBe(1500)
    // Par défaut, deux notes de la cadence.
    expect(challengeHoldMs(challengeById('malignant-monstrosity'))).toBe(1250)
  })

  it('intercale ses notes bonus sur un temps quand la cadence le permet, et les pose sur le temps sinon', () => {
    const rider = chartOf('carrion-rider')
    expect(rider.rules.bonus.onBeat).toBe(false)
    const intercalated = rider.notes.filter((note) => note.bonus && !note.onBeat)
    expect(intercalated.length).toBeGreaterThan(rider.notes.length / 3)
    const fast = chartOf('abyss-sovereign')
    expect(fast.rules.bonus.onBeat).toBe(true)
    expect(fast.rules.distinctFret).toBe(true)
    expect(fast.notes.some((note) => note.bonus && note.onBeat)).toBe(true)
  })

  it('fait sauter les notes de Spine Twister bien plus loin que celles des autres boss', () => {
    const { notes } = chartOf('spine-twister')
    const jumps = notes.slice(1).map((note, i) => Math.abs(note.fret - notes[i].fret))
    expect(Math.max(...jumps)).toBeGreaterThan(BOSS_RULES.reachFrets)
    expect(Math.max(...jumps)).toBeLessThanOrEqual(9)
  })

  it('juge le combat sur la vie du boss du challenge', () => {
    const challenge = challengeById('rust-hierophant')
    const rules = challengeRules(challenge)
    const state = createBossState(rules)
    expect(state.bossLife).toBe(challengeBossLife(challenge))
    const notes = createBossChart(challengeLevel(challenge), STANDARD_TUNING, seeded(2), 0, rules)
    let s = bossReducer(state, { type: 'start', now: 0, notes }, rules)
    // Toutes les notes du boss frappées pile (les tenues, tenues jusqu'au bout,
    // pendant que les suivantes se jouent) : il tombe à la dernière de sa vie.
    for (const note of notes) {
      if (s.phase !== 'playing') break
      if (note.bonus) continue
      s = bossReducer(s, { type: 'press', pc: note.pc, at: note.hitAt }, rules)
    }
    expect(s.phase).toBe('won')
    expect(s.bossLife).toBe(0)
  })
})
