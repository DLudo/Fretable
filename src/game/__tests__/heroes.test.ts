import { afterEach, describe, expect, it } from 'vitest'

import { HERO_RULES } from '@/game/config'
import {
  createCluster,
  createHeroChallenge,
  heroFactor,
  heroHints,
  heroKeyRoot,
  heroPool,
  isClusterStep,
  isNightmareNote,
  levelPositions,
} from '@/game/engine/hero'
import { noteWindowFor } from '@/game/engine/modifiers'
import { retainedScore } from '@/game/engine/rating'
import { gameReducer } from '@/game/engine/reducer'
import { noteDeadlineAt } from '@/game/engine/selectors'
import { canStartTriad } from '@/game/engine/triad'
import { NO_PERKS, type Challenge, type GameState, type Perks } from '@/game/engine/types'
import {
  chooseHero,
  HEROES,
  heroPerksFor,
  resetHero,
  selectedHero,
  unlockHeroForTesting,
} from '@/game/heroes'
import { LEVELS, WORLDS } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { scaleBoxes, scaleKindsFor, scaleName, scalePitchClasses } from '@/game/music/scales'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'
import { bossBeaten, EMPTY_PROGRESS, recordBossWin } from '@/game/progress'
import { EMPTY_STATS, recordAnswer, type FretboardStats } from '@/game/stats'

import { TEST_LEVEL, testState } from './fixtures'

const tuning = STANDARD_TUNING
const note = (id: number, stringIndex: number, fret: number, extra = {}): Challenge => ({
  id,
  stringIndex,
  fret,
  pc: pitchClassAt(tuning, stringIndex, fret),
  ...extra,
})
const perks = (overrides: Partial<Perks>): Perks => ({ ...NO_PERKS, ...overrides })

/** Lance une partie d'essai avec ces bonus, sur la note `first`. */
function started(overrides: Partial<Perks>, first = note(1, 0, 3)): GameState {
  return gameReducer(testState(), {
    type: 'start',
    now: 1000,
    challenge: first,
    perks: perks(overrides),
  })
}

/** Joue juste la note en cours, `reaction` ms après son apparition. */
const answer = (s: GameState, reaction: number, correct = true) =>
  gameReducer(s, {
    type: 'guess',
    pc: (correct ? s.challenge!.pc : (s.challenge!.pc + 1) % 12) as PitchClass,
    now: s.challengeShownAt! + reaction,
  })

describe('héros : catalogue et déblocage', () => {
  afterEach(() => resetHero())

  it('compte « aucun » puis un héros par palier, nommé comme son monde (l’initiation n’en donne pas)', () => {
    const tiers = WORLDS.filter((world) => !world.initiation)
    expect(HEROES[0].id).toBe('none')
    expect(HEROES.slice(1).map((hero) => hero.name)).toEqual(tiers.map((world) => world.name))
    expect(HEROES.slice(1).map((hero) => hero.tier)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('porte les noms des boss donnés par le game design', () => {
    expect(WORLDS.map((world) => world.boss.name)).toEqual([
      'Cognitive Executioner',
      'Nail Butcher',
      'Aura Crusher',
      'Flesh Sacrificer',
      'Hope Smasher',
      'Eater of Sanity',
      'Nightmares Bearer',
      'Malignant Monstrosity',
      'Mentor of Satan',
    ])
  })

  it('ouvre un héros quand son boss tombe', () => {
    expect(bossBeaten(EMPTY_PROGRESS, 3)).toBe(false)
    const progress = recordBossWin(EMPTY_PROGRESS, 3, 2)
    expect(bossBeaten(progress, 3)).toBe(true)
    expect(bossBeaten(progress, 2)).toBe(false)
  })

  it('refuse un héros verrouillé, et retombe sur « aucun » s’il se verrouille', () => {
    expect(chooseHero(EMPTY_PROGRESS, 'flesh-sacrificer')).toBe(false)
    expect(selectedHero(EMPTY_PROGRESS)).toBe('none')
    const progress = recordBossWin(EMPTY_PROGRESS, 3, 1)
    expect(chooseHero(progress, 'flesh-sacrificer')).toBe(true)
    expect(selectedHero(progress)).toBe('flesh-sacrificer')
    expect(selectedHero(EMPTY_PROGRESS)).toBe('none')
  })
})

describe('héros débloqués pour les essais', () => {
  afterEach(() => resetHero())

  it('ouvre le héros sans compter son boss vaincu', () => {
    const hero = HEROES.find((h) => h.tier === 5)!
    expect(chooseHero(EMPTY_PROGRESS, hero.id)).toBe(false)
    unlockHeroForTesting(hero)
    expect(bossBeaten(EMPTY_PROGRESS, 5)).toBe(false)
    expect(chooseHero(EMPTY_PROGRESS, hero.id)).toBe(true)
    expect(selectedHero(EMPTY_PROGRESS)).toBe(hero.id)
  })
})

describe('Nail Butcher : tous les modes', () => {
  it('ouvre les modes qui prolongent la couleur de la triade', () => {
    expect(scaleKindsFor('major')).toEqual(['pentatonic', 'diatonic', 'lydian', 'mixolydian'])
    expect(scaleKindsFor('minor')).toEqual(['pentatonic', 'diatonic', 'dorian', 'phrygian'])
    expect(scalePitchClasses(2, 'minor', 'dorian')).toEqual([2, 4, 5, 7, 9, 11, 0])
    expect(scaleName(5, 'major', 'lydian')).toBe('Fa lydien')
    // Trois notes par corde, comme la gamme complète.
    const box = scaleBoxes(tuning, 9, 'minor', { min: 1, max: 12 }, 'phrygian')[0]
    expect(box).toHaveLength(18)
  })

  it('rapporte 30 % de plus sur les notes de triade et de parcours, pas ailleurs', () => {
    const hero = perks({ hero: 'nail-butcher' })
    const factor = HERO_RULES.nailButcher.scoreFactor
    expect(heroFactor(hero, note(1, 0, 3, { triad: true }), 800, { assisted: false })).toBe(factor)
    expect(heroFactor(hero, note(1, 0, 3, { scale: true }), 800, { assisted: false })).toBe(factor)
    expect(heroFactor(hero, note(1, 0, 3), 800, { assisted: false })).toBe(1)
  })
})

describe('Aura Crusher : bonus de tonalité', () => {
  it('suit la tonalité majeure de la dernière note trouvée', () => {
    let s = started({ hero: 'aura-crusher' }, note(1, 0, 3)) // Sol
    expect(heroKeyRoot(s)).toBeNull()
    s = answer(s, 900)
    expect(heroKeyRoot(s)).toBe(7)
    const pool = heroPool(TEST_LEVEL, tuning, s.perks, heroKeyRoot(s))
    const inKey = new Set(scalePitchClasses(7, 'major', 'diatonic'))
    expect(pool.positions.length).toBeGreaterThan(0)
    for (const p of pool.positions) {
      expect(inKey.has(pitchClassAt(tuning, p.stringIndex, p.fret))).toBe(true)
    }
    // Une erreur ne change pas la tonalité.
    s = gameReducer(s, { type: 'next', challenge: note(2, 1, 1), now: 5000 })
    s = answer(s, 900, false)
    expect(heroKeyRoot(s)).toBe(7)
  })

  it('reste sans effet sans ce héros', () => {
    const s = answer(started({}, note(1, 0, 3)), 900)
    expect(heroKeyRoot(s)).toBeNull()
  })
})

describe('Flesh Sacrificer : notes groupées', () => {
  it('forme une grappe serrée, sans répéter la note qui précède', () => {
    const anchor = note(1, 2, 5)
    for (let seed = 0; seed < 20; seed++) {
      let x = seed / 20
      const random = () => (x = (x * 9301 + 49297) % 1)
      const cluster = createCluster(anchor, levelPositions(TEST_LEVEL), tuning, random)
      expect(cluster).toHaveLength(HERO_RULES.fleshSacrificer.size - 1)
      const frets = [anchor.fret, ...cluster.map((p) => p.fret)]
      expect(Math.max(...frets) - Math.min(...frets)).toBeLessThanOrEqual(
        HERO_RULES.fleshSacrificer.maxFretSpan,
      )
      const pcs = [anchor.pc, ...cluster.map((p) => pitchClassAt(tuning, p.stringIndex, p.fret))]
      pcs.slice(1).forEach((pc, i) => expect(pc).not.toBe(pcs[i]))
      // Chaque note suit la précédente de près : même corde ou voisine, un ton au plus.
      const path = [anchor, ...cluster]
      path.slice(1).forEach((p, i) => {
        expect(Math.abs(p.stringIndex - path[i].stringIndex)).toBeLessThanOrEqual(1)
        expect(Math.abs(p.fret - path[i].fret)).toBeLessThanOrEqual(2)
      })
    }
  })

  it('n’enchaîne que sur la même corde ou une voisine, à un ton au plus', () => {
    const at = { stringIndex: 2, fret: 5 }
    expect(isClusterStep(at, { stringIndex: 3, fret: 5 })).toBe(true)
    expect(isClusterStep(at, { stringIndex: 1, fret: 7 })).toBe(true)
    expect(isClusterStep(at, { stringIndex: 2, fret: 3 })).toBe(true)
    // Deux cordes plus loin, ou un ton et demi : trop loin.
    expect(isClusterStep(at, { stringIndex: 4, fret: 5 })).toBe(false)
    expect(isClusterStep(at, { stringIndex: 2, fret: 8 })).toBe(false)
    expect(isClusterStep(at, { stringIndex: 3, fret: 2 })).toBe(false)
  })

  it('garde la file jusqu’au bout, et bloque les triades pendant ce temps', () => {
    let s = started({ hero: 'flesh-sacrificer' })
    s = answer(s, 700)
    s = gameReducer(s, {
      type: 'next',
      challenge: note(2, 1, 5),
      now: 3000,
      queue: [
        { stringIndex: 2, fret: 6 },
        { stringIndex: 3, fret: 5 },
      ],
    })
    expect(s.queue).toHaveLength(2)
    expect(canStartTriad({ ...s, triadCooldown: 0 })).toBe(false)
    expect(canStartTriad({ ...s, triadCooldown: 0, queue: [] })).toBe(true)
    s = answer(s, 700)
    // `next` sans file : elle ne change pas (la note de l'octave du tuner passe devant).
    s = gameReducer(s, { type: 'next', challenge: note(3, 0, 8), now: 5000 })
    expect(s.queue).toHaveLength(2)
    s = gameReducer(
      { ...s, locked: true },
      {
        type: 'next',
        challenge: note(4, 2, 6),
        now: 6000,
        queue: [],
      },
    )
    expect(s.queue).toHaveLength(0)
  })
})

describe('Hope Smasher : faiblesses révélées', () => {
  const weak = [
    { stringIndex: 0, fret: 2 },
    { stringIndex: 5, fret: 12 },
  ]
  const hero = perks({ hero: 'hope-smasher', heroFocus: weak })

  it('retient les cases les plus fragiles du joueur', () => {
    const level = LEVELS.find((l) => l.id === 'string-0')!
    const perksOf = heroPerksFor('hope-smasher', level, EMPTY_STATS)
    expect(perksOf.heroFocus).toHaveLength(HERO_RULES.hopeSmasher.notes)
    expect(perksOf.ringMs).toBeNull()
  })

  it('révèle une case fragile une fois sur deux, jamais une autre', () => {
    expect(heroHints(hero, note(9, 0, 2), 0.4)).toBe(true)
    expect(heroHints(hero, note(9, 0, 2), 0.6)).toBe(false)
    // Une case bien mémorisée, jamais.
    expect(heroHints(hero, note(9, 0, 3), 0)).toBe(false)
    // Ni triade, ni parcours de gamme, ni coup de pouce.
    expect(heroHints(hero, note(9, 0, 2, { triad: true }), 0)).toBe(false)
    expect(heroHints(hero, note(9, 0, 2, { scale: true }), 0)).toBe(false)
    expect(heroHints(hero, note(9, 0, 2, { assist: true }), 0)).toBe(false)
    expect(heroHints(perks({ heroFocus: weak }), note(9, 0, 2), 0)).toBe(false)
  })

  it('ne verse que 25 % des points d’une note révélée', () => {
    let s = started({ hero: 'hope-smasher', heroFocus: weak }, note(1, 0, 2, { hint: true }))
    s = answer(s, 900) // 600 points au barème
    expect(s.lastResult!.points).toBe(Math.round(600 * HERO_RULES.hopeSmasher.scoreFactor))
    // Les étoiles, elles, ignorent le facteur du héros.
    expect(retainedScore(s.results)).toBe(600)
    // Même case fragile, mais pas révélée : tous ses points.
    expect(heroFactor(hero, note(2, 0, 2), 900, { assisted: false })).toBe(1)
  })
})

describe('Eater of Sanity : tout ou rien', () => {
  it('fait monter le score de 30 %, sauf les notes trouvées en plus de 2 s', () => {
    let s = started({ hero: 'eater-of-sanity' })
    s = answer(s, 900) // 600 points au barème
    expect(s.lastResult!.points).toBe(Math.round(600 * HERO_RULES.eaterOfSanity.scoreFactor))
    s = gameReducer(s, { type: 'next', challenge: note(2, 1, 1), now: 4000 })
    s = answer(s, 2200) // au-delà de 2 s : rien
    expect(s.lastResult!.correct).toBe(true)
    expect(s.lastResult!.points).toBe(0)
    // Les étoiles se jugent sans le +30 % (la note annulée ne vaut rien).
    expect(retainedScore(s.results)).toBe(600)
  })
})

describe('Nightmares Bearer : cauchemars récurrents', () => {
  const weak = [
    { stringIndex: 0, fret: 1 },
    { stringIndex: 5, fret: 12 },
  ]
  it('pèse deux fois plus lourd sur les notes fragiles, qui rapportent 30 % de plus', () => {
    const hero = perks({ hero: 'nightmares-bearer', heroFocus: weak })
    const pool = heroPool(TEST_LEVEL, tuning, hero, null)
    expect(pool.positions).toHaveLength(72)
    expect(pool.weights.filter((w) => w === 2)).toHaveLength(2)
    expect(heroFactor(hero, note(1, 0, 1), 900, { assisted: false })).toBe(1.3)
    expect(heroFactor(hero, note(1, 0, 2), 900, { assisted: false })).toBe(1)
  })

  it('désigne les notes fragiles ordinaires, que le manche nimbe de violet', () => {
    const hero = perks({ hero: 'nightmares-bearer', heroFocus: weak })
    expect(isNightmareNote(hero, note(1, 0, 1))).toBe(true)
    expect(isNightmareNote(hero, note(1, 5, 12))).toBe(true)
    expect(isNightmareNote(hero, note(1, 0, 2))).toBe(false)
    // Ni triade, ni parcours de gamme, ni coup de pouce : ils ne rapportent pas plus.
    expect(isNightmareNote(hero, note(1, 0, 1, { triad: true }))).toBe(false)
    expect(isNightmareNote(hero, note(1, 0, 1, { scale: true }))).toBe(false)
    expect(isNightmareNote(hero, note(1, 0, 1, { assist: true }))).toBe(false)
    // Mêmes cases, autre héros : rien.
    expect(
      isNightmareNote(perks({ hero: 'mentor-of-satan', heroFocus: weak }), note(1, 0, 1)),
    ).toBe(false)
  })

  it('tire les notes fragiles environ deux fois plus souvent', () => {
    const hero = perks({ hero: 'nightmares-bearer', heroFocus: weak })
    const pool = heroPool(TEST_LEVEL, tuning, hero, null)
    let x = 0
    const random = () => (x = (x + 0.6180339887) % 1)
    let hits = 0
    const draws = 7400
    for (let i = 0; i < draws; i++) {
      const c = createHeroChallenge(i, pool, tuning, random)
      if (weak.some((p) => p.stringIndex === c.stringIndex && p.fret === c.fret)) hits++
    }
    // 2 cases de poids 2 sur un total de 74 : 4 / 74 des tirages.
    expect(hits / draws).toBeGreaterThan(0.045)
    expect(hits / draws).toBeLessThan(0.063)
  })
})

describe('Malignant Monstrosity et Mentor of Satan : anneaux', () => {
  it('impose un anneau de 3 s, le plus court l’emportant sur celui du niveau', () => {
    const hero = heroPerksFor('malignant-monstrosity', TEST_LEVEL, EMPTY_STATS)
    expect(hero.ringMs).toBe(3000)
    expect(noteWindowFor({ level: TEST_LEVEL, perks: perks(hero) })).toBe(3000)
    const ringed = { ...TEST_LEVEL, modifiers: { ringMs: 2500 } }
    expect(noteWindowFor({ level: ringed, perks: perks(hero) })).toBe(2500)
    const s = started(hero)
    expect(noteDeadlineAt(s)).toBe(1000 + 3000)
    const missed = gameReducer(s, { type: 'noteTimeUp', now: 4000 })
    expect(missed.mistakes).toBe(1)
    expect(heroFactor(perks(hero), note(1, 0, 1), 900, { assisted: false })).toBe(1.5)
  })

  it('Mentor of Satan : notes fragiles seules, anneau un peu sous la moyenne du joueur, ×2', () => {
    let stats: FretboardStats = EMPTY_STATS
    for (let fret = 1; fret <= 12; fret++) {
      stats = recordAnswer(stats, 'g', { stringIndex: 0, fret, correct: true, reactionMs: 2000 })
    }
    // Corde de Mi grave du palier 4 : ses douze cases, dièses compris.
    const level = LEVELS.find((l) => l.id === 'string-0')!
    const hero = heroPerksFor('mentor-of-satan', level, stats)
    expect(hero.ringMs).toBe(1800)
    expect(hero.heroFocus).toHaveLength(HERO_RULES.mentorOfSatan.notes)
    const pool = heroPool(level, tuning, perks(hero), null)
    expect(pool.positions).toEqual(hero.heroFocus)
    expect(heroFactor(perks(hero), note(1, 0, 1), 900, { assisted: false })).toBe(2)
    // Sans statistiques, l'allure visée du niveau sert de moyenne.
    const fresh = heroPerksFor('mentor-of-satan', level, EMPTY_STATS)
    expect(fresh.ringMs).toBeGreaterThan(HERO_RULES.mentorOfSatan.minRingMs)
  })

  it('les étoiles ignorent le facteur du héros', () => {
    let s = started({ hero: 'mentor-of-satan' })
    s = answer(s, 900)
    expect(s.lastResult!.points).toBe(1200)
    expect(retainedScore(s.results)).toBe(600)
  })
})
