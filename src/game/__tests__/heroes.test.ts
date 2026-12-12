import { afterEach, describe, expect, it } from 'vitest'

import { HERO_RULES } from '@/game/config'
import {
  createCluster,
  createPair,
  createHeroChallenge,
  heroFactor,
  heroHints,
  heroPool,
  isClusterStep,
  isNightmareNote,
  levelPositions,
} from '@/game/engine/hero'
import { noteWindowFor } from '@/game/engine/modifiers'
import { retainedScore } from '@/game/engine/rating'
import { gameReducer } from '@/game/engine/reducer'
import { basePoints } from '@/game/engine/scoring'
import { noteDeadlineAt } from '@/game/engine/selectors'
import { canStartTriad } from '@/game/engine/triad'
import { NO_PERKS, type Challenge, type GameState, type Perks } from '@/game/engine/types'
import { challengeOfHero } from '@/game/challenges'
import {
  chooseHero,
  HEROES,
  heroOrigin,
  heroPerksFor,
  heroUnlockHint,
  resetHero,
  selectedHero,
  unlockHeroForTesting,
} from '@/game/heroes'
import { LEVELS, TIERS, WORLDS } from '@/game/levels/levels'
import { isSharp, type PitchClass } from '@/game/music/notes'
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

  it('compte « aucun » puis un héros par palier de la campagne, nommé comme son monde, puis ceux des challenges', () => {
    const tiers = WORLDS.filter((world) => !world.initiation)
    expect(HEROES[0].id).toBe('none')
    expect(HEROES.slice(1, 1 + TIERS).map((hero) => hero.name)).toEqual(
      tiers.map((world) => world.name),
    )
    expect(HEROES.slice(1).map((hero) => hero.tier)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    // Les héros des anciens paliers 7 et 8 se gagnent en challenge, contre leur boss.
    for (const hero of HEROES.slice(1 + TIERS)) {
      expect(challengeOfHero(hero.tier)?.name).toBe(hero.name)
      expect(heroOrigin(hero)).toBe('Challenge')
      expect(heroUnlockHint(hero)).toBe(`Bats ${hero.name} en challenge`)
    }
    expect(heroOrigin(HEROES[3])).toBe('Palier 3')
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

describe('Aura Crusher : notes doubles', () => {
  const { windowMs, maxFretStep } = HERO_RULES.auraCrusher
  const positions = levelPositions(TEST_LEVEL, tuning)

  it('tire la voisine sur une corde adjacente, à deux cases au plus, sur une autre note', () => {
    const anchor = note(1, 2, 5)
    for (let seed = 0; seed < 30; seed++) {
      let x = seed / 30
      const random = () => (x = (x * 9301 + 49297) % 1)
      const pair = createPair(anchor, positions, tuning, random)!
      expect(Math.abs(pair.stringIndex - anchor.stringIndex)).toBe(1)
      expect(Math.abs(pair.fret - anchor.fret)).toBeLessThanOrEqual(maxFretStep)
      expect(pair.pc).toBe(pitchClassAt(tuning, pair.stringIndex, pair.fret))
      expect(pair.pc).not.toBe(anchor.pc)
      // Deux naturelles : jamais un dièse à côté d'une note naturelle.
      expect(isSharp(pair.pc)).toBe(false)
    }
    // Deux dièses autour d'un dièse.
    const sharp = note(2, 2, 4) // Fa♯
    for (let i = 0; i < 10; i++) {
      const pair = createPair(sharp, positions, tuning, () => i / 10)!
      expect(isSharp(pair.pc)).toBe(true)
    }
    // Une seule corde au niveau : pas de voisine.
    const oneString = positions.filter((p) => p.stringIndex === 2)
    expect(createPair(anchor, oneString, tuning, () => 0)).toBeNull()
  })

  /** Note double : Ré (corde de La, case 5) et sa voisine Sol (corde de Ré, case 5). */
  const doubled = (id: number) => {
    const main = note(id, 1, 5) // Ré
    const pair = { stringIndex: 2, fret: 5, pc: pitchClassAt(tuning, 2, 5) } // Sol
    return { ...main, pair }
  }
  const press = (s: GameState, pc: number, at: number) =>
    gameReducer(s, { type: 'guess', pc: pc as PitchClass, now: s.challengeShownAt! + at })

  it('ne compte la note double que si ses deux touches arrivent ensemble', () => {
    let s = started({ hero: 'aura-crusher' }, doubled(1))
    const { pc, pair } = s.challenge!
    // Une seule touche : rien n'est joué, elle attend l'autre.
    s = press(s, pair!.pc, 800)
    expect(s.lastResult).toBeNull()
    expect(s.pairHalf).toEqual({ pc: pair!.pc, at: s.challengeShownAt! + 800 })
    // L'autre, dans la fenêtre : la note est trouvée, au temps de la seconde touche.
    s = press(s, pc, 800 + windowMs - 50)
    expect(s.lastResult!.correct).toBe(true)
    expect(s.lastResult!.reactionMs).toBe(800 + windowMs - 50)
    expect(s.correctCount).toBe(1)
    // Elle vaut son prix fixe, quel que soit le temps ; les étoiles s'en tiennent au barème.
    expect(s.lastResult!.points).toBe(HERO_RULES.auraCrusher.pairPoints)
    expect(retainedScore(s.results)).toBe(basePoints(800 + windowMs - 50))
    // La note suivante repart sans moitié en attente.
    s = gameReducer(s, { type: 'next', challenge: doubled(2), now: 5000 })
    expect(s.pairHalf).toBeNull()
  })

  it('laisse rejouer sans pénalité une touche seule, la même deux fois ou trop tardive', () => {
    let s = started({ hero: 'aura-crusher' }, doubled(1))
    const { pc, pair } = s.challenge!
    s = press(s, pc, 500)
    s = press(s, pc, 600) // la même touche : elle attend toujours l'autre
    expect(s.lastResult).toBeNull()
    s = press(s, pair!.pc, 600 + windowMs + 1) // trop tard : elle devient la première
    expect(s.lastResult).toBeNull()
    expect(s.mistakes).toBe(0)
    expect(s.pairHalf!.pc).toBe(pair!.pc)
    s = press(s, pc, 600 + windowMs + 100)
    expect(s.lastResult!.correct).toBe(true)
  })

  it('compte une autre touche comme une erreur', () => {
    let s = started({ hero: 'aura-crusher' }, doubled(1))
    const { pc, pair } = s.challenge!
    const other = [...Array(12).keys()].find((n) => n !== pc && n !== pair!.pc)!
    s = press(s, pc, 400)
    s = press(s, other, 450)
    expect(s.lastResult!.correct).toBe(false)
    expect(s.mistakes).toBe(1)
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
    const pool = heroPool(TEST_LEVEL, tuning, hero)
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
    const pool = heroPool(TEST_LEVEL, tuning, hero)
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
    const pool = heroPool(level, tuning, perks(hero))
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
