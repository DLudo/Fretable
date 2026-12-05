import { describe, expect, it } from 'vitest'

import { levelRules } from '@/components/game/level-rules'
import { coinReward } from '@/game/coins'
import { MODIFIER_RULES } from '@/game/config'
import { drawRange, isUntimed, livesLeft, maxLives, sectionIndex } from '@/game/engine/modifiers'
import { gameReducer } from '@/game/engine/reducer'
import { deadlineAt, noteDeadlineAt } from '@/game/engine/selectors'
import { canStartTriad } from '@/game/engine/triad'
import type { Challenge, GameState } from '@/game/engine/types'
import {
  getLevel,
  levelIndexOf,
  maxAverageReactionMs,
  type LevelConfig,
} from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { scaleBoxes, shapeAroundTriad } from '@/game/music/scales'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'
import { triadVoicings } from '@/game/music/chords'

import { TEST_LEVEL, testState } from './fixtures'

const note = (id: number): Challenge => {
  const fret = (id % 12) + 1
  return { id, stringIndex: 3, fret, pc: pitchClassAt(STANDARD_TUNING, 3, fret) }
}

/** Partie lancée à 1 000 ms sur une variante du niveau d'essai. */
function started(modifiers: LevelConfig['modifiers'], targetCount = 10): GameState {
  const s = gameReducer(testState(), { type: 'start', now: 1000, challenge: note(1) })
  return { ...s, level: { ...TEST_LEVEL, targetCount, modifiers } }
}
const wrong = (s: GameState, now: number) =>
  gameReducer(s, { type: 'guess', pc: ((s.challenge!.pc + 1) % 12) as PitchClass, now })

/** Anneau d'essai (ms). */
const RING_MS = 3000

describe('anneau', () => {
  const ring = started({ ringMs: RING_MS })

  it('donne à chaque note ordinaire son délai', () => {
    expect(noteDeadlineAt(ring)).toBe(1000 + RING_MS)
    expect(noteDeadlineAt(started({}))).toBeNull()
  })

  it('manque la note quand il se vide : une erreur, sans progression', () => {
    expect(gameReducer(ring, { type: 'noteTimeUp', now: 1000 + RING_MS - 1 })).toBe(ring)
    const missed = gameReducer(ring, { type: 'noteTimeUp', now: 1000 + RING_MS })
    expect(missed).toMatchObject({ locked: true, mistakes: 1, correctCount: 0, streak: 0 })
    expect(missed.lastResult).toMatchObject({ guess: null, correct: false, reactionMs: null })
  })

  it('refuse une réponse arrivée après son échéance', () => {
    const late = gameReducer(ring, {
      type: 'guess',
      pc: ring.challenge!.pc,
      now: 1000 + RING_MS + 50,
    })
    expect(late.lastResult).toMatchObject({ guess: null, correct: false })
    expect(late.mistakes).toBe(1)
  })

  it('remplace le compte à rebours : pas d’échéance de partie, ni de coup de pouce', () => {
    expect(isUntimed(ring.level)).toBe(true)
    expect(deadlineAt(ring)).toBeNull()
    expect(deadlineAt(started({}))).toBe(1000 + TEST_LEVEL.durationMs)
    // Bien après la durée du niveau, la partie continue.
    const shownAt = 1000 + TEST_LEVEL.durationMs * 2
    const late = gameReducer(
      { ...ring, challengeShownAt: shownAt },
      { type: 'guess', pc: ring.challenge!.pc, now: shownAt + 500 },
    )
    expect(late).toMatchObject({ phase: 'playing', correctCount: 1, mistakes: 0 })
    // Le coup de pouce n'est jamais offert, même à un joueur très lent.
    let s = started({ ringMs: 60_000 }, 30)
    for (let i = 0; i < 6; i++) {
      s = gameReducer(s, {
        type: 'guess',
        pc: s.challenge!.pc,
        now: s.challengeShownAt! + 9000,
        roll: 0,
      })
      s = gameReducer(s, { type: 'next', challenge: note(i + 2), now: s.lastResult!.at + 500 })
    }
    expect(s.assistUsed).toBe(false)
    expect(s.bonusTimeMs).toBe(0)
  })

  it('épargne les notes de triade, qui ont leur propre anneau', () => {
    expect(noteDeadlineAt({ ...ring, challenge: { ...note(2), triad: true } })).toBeNull()
  })
})

describe('vies', () => {
  it('mettent fin à la partie à la dernière erreur permise', () => {
    let s = started({ lives: 3 })
    expect(livesLeft(s)).toBe(3)
    for (let i = 0; i < 2; i++) {
      s = wrong(s, 2000 + i * 2000)
      expect(s.phase).toBe('playing')
      s = gameReducer(s, { type: 'next', challenge: note(i + 2), now: 3000 + i * 2000 })
    }
    expect(livesLeft(s)).toBe(1)
    s = wrong(s, 7000)
    expect(s).toMatchObject({ phase: 'lost', endedAt: 7000, mistakes: 3 })
    expect(livesLeft(s)).toBe(0)
    expect(livesLeft(started({}))).toBeNull()
  })

  it('comptent aussi les notes manquées à l’anneau', () => {
    let s = started({ ringMs: 5000, lives: 1 })
    s = gameReducer(s, { type: 'noteTimeUp', now: 6000 })
    expect(s.phase).toBe('lost')
  })
})

describe('révision', () => {
  const level = getLevel(levelIndexOf('neck-8'))

  it('parcourt les trois positions, une par tiers de partie', () => {
    expect(level.modifiers?.sections).toHaveLength(3)
    const at = (elapsedMs: number) => ({ elapsedMs, correctCount: 0 })
    expect(drawRange(level, at(0))).toEqual({ min: 1, max: 5 })
    expect(drawRange(level, at(39_000))).toEqual({ min: 1, max: 5 })
    expect(drawRange(level, at(41_000))).toEqual({ min: 5, max: 8 })
    expect(drawRange(level, at(100_000))).toEqual({ min: 8, max: 12 })
    // Le temps accordé en plus prolonge la dernière.
    expect(sectionIndex(level, at(130_000))).toBe(2)
    expect(drawRange(getLevel(levelIndexOf('neck-1')), at(50_000))).toEqual({ min: 1, max: 12 })
  })

  it('en anneau, sans chrono, change de position par tiers des notes à trouver', () => {
    const base = getLevel(levelIndexOf('neck-13'))
    const ringed = { ...base, modifiers: { ...base.modifiers, ringMs: 3000 } }
    expect(isUntimed(base)).toBe(false)
    expect(isUntimed(ringed)).toBe(true)
    const third = ringed.targetCount / 3
    const after = (correctCount: number) => ({ elapsedMs: 999_999, correctCount })
    expect(drawRange(ringed, after(0))).toEqual({ min: 1, max: 5 })
    expect(drawRange(ringed, after(Math.ceil(third) - 1))).toEqual({ min: 1, max: 5 })
    expect(drawRange(ringed, after(Math.ceil(third)))).toEqual({ min: 5, max: 8 })
    expect(drawRange(ringed, after(ringed.targetCount))).toEqual({ min: 8, max: 12 })
  })
})

describe('gardien à anneau', () => {
  const level = getLevel(levelIndexOf('neck-15'))

  it('donne à chaque note le plafond de réaction de la partie, et ses vies à la place du chrono', () => {
    const ring = level.modifiers!.ringMs!
    expect(ring).toBe(Math.round(maxAverageReactionMs(level) / 10) * 10)
    const s: GameState = { ...started({}), level }
    expect(noteDeadlineAt(s)).toBe(1000 + ring)
    expect(deadlineAt(s)).toBeNull()
    expect(level.modifiers?.lives).toBe(MODIFIER_RULES.lives)
  })

  it('laisse les triades surgir comme ailleurs', () => {
    const s: GameState = { ...started({}), level, phase: 'playing' }
    expect(canStartTriad(s)).toBe(true)
  })
})

describe('gamme majeure', () => {
  it('dessine des formes de trois notes par corde, la main étirée sur six cases au plus', () => {
    const boxes = scaleBoxes(STANDARD_TUNING, 0, 'major', { min: 1, max: 12 }, 'diatonic')
    expect(boxes.length).toBeGreaterThan(0)
    for (const box of boxes) {
      expect(box).toHaveLength(18)
      for (let s = 0; s < 6; s++) expect(box.filter((n) => n.stringIndex === s)).toHaveLength(3)
      const frets = box.map((n) => n.fret)
      expect(Math.max(...frets) - Math.min(...frets)).toBeLessThanOrEqual(6)
      expect(new Set(box.map((n) => n.pc)).size).toBe(7)
    }
  })

  it('prolonge une triade par la gamme complète sur les niveaux qui la demandent', () => {
    const [voicing] = triadVoicings(STANDARD_TUNING, 7, 'major', {
      frets: { min: 1, max: 12 },
      strings: [0, 1, 2, 3, 4, 5],
      maxFretSpan: 3,
    })
    const shape = shapeAroundTriad(STANDARD_TUNING, voicing, { min: 1, max: 12 }, 'diatonic')
    expect(shape?.shape.kind).toBe('diatonic')
    expect(shape?.shape.notes).toHaveLength(18)
    expect(getLevel(levelIndexOf('neck-9')).modifiers?.fullScale).toBe(true)
  })
})

describe('répit', () => {
  it('double les pièces du score', () => {
    expect(coinReward({ score: 30_000, stars: 2, multiplier: 2 })).toMatchObject({
      fromScore: 6000,
      scoreMultiplier: 2,
      completion: 300,
      total: 6300,
    })
    expect(coinReward({ score: 30_000, stars: 2 })).not.toHaveProperty('scoreMultiplier')
  })
})

describe('règles annoncées', () => {
  const rules = (n: number) => levelRules(getLevel(levelIndexOf(`neck-${n}`))).map((r) => r.id)

  it('suivent le tableau de Neck of madness', () => {
    expect([1, 3].map(rules)).toEqual([[], []])
    expect(rules(2)).toEqual(['focus'])
    expect(rules(5)).toEqual(['guardian', 'ring', 'lives'])
    expect(rules(6)).toEqual(['coins'])
    expect(rules(8)).toEqual(['sections'])
    expect(rules(9)).toEqual(['scale'])
    expect(rules(10)).toEqual(['guardian', 'ring', 'lives'])
    expect(rules(11)).toEqual(['combo'])
    expect([7, 12].map(rules)).toEqual([[], []])
    expect(rules(13)).toEqual(['sections'])
    expect(rules(14)).toEqual(['focus'])
    expect(rules(15)).toEqual(['guardian', 'ring', 'lives'])
  })
})

describe('cœurs', () => {
  const right = (s: GameState, now: number) =>
    gameReducer(s, { type: 'guess', pc: s.challenge!.pc, now })
  const withHeart = (s: GameState, id: number, now: number) =>
    gameReducer(s, { type: 'next', challenge: { ...note(id), heart: true }, now })

  it('rendent une vie quand la note au cœur est trouvée', () => {
    let s = wrong(started({ lives: 3 }), 2000)
    expect(livesLeft(s)).toBe(2)
    s = right(withHeart(s, 2, 3000), 3500)
    expect(livesLeft(s)).toBe(3)
    expect(s.lastResult).toMatchObject({ correct: true, heart: true })
    // Les étoiles jugent toujours l'erreur.
    expect(s.mistakes).toBe(1)
  })

  it('ne dépassent jamais le maximum', () => {
    const fresh = started({ lives: 3 })
    const s = right({ ...fresh, challenge: { ...fresh.challenge!, heart: true } }, 1800)
    expect(livesLeft(s)).toBe(3)
    expect(s.lastResult?.heart).toBeUndefined()
  })

  it('ne rendent rien sur une erreur', () => {
    let s = wrong(started({ lives: 3 }), 2000)
    s = wrong(withHeart(s, 2, 3000), 3500)
    expect(livesLeft(s)).toBe(1)
  })

  it('comptent la Passion dans le maximum', () => {
    const s = started({ lives: 3 })
    const passion = { ...s, perks: { ...s.perks, extraLives: 1 } }
    expect(maxLives(passion)).toBe(4)
    expect(livesLeft(passion)).toBe(4)
    expect(maxLives(started({}))).toBeNull()
  })
})
