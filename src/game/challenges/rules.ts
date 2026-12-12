import { BOSS_RULES, CHALLENGE_RULES } from '@/game/config'
import type { ChartRules } from '@/game/boss/chart'
import type { BossRules } from '@/game/boss/reducer'
import { BOSS_SPEED, bossTravelAt } from '@/game/boss/speed'
import type { LevelConfig } from '@/game/levels/levels'
import type { Challenge } from './catalog'

/** Durée d'un temps de la musique d'un challenge (ms). */
export const beatMsOf = (challenge: Pick<Challenge, 'song'>): number => 60_000 / challenge.song.bpm

/**
 * Cadence d'un challenge : l'écart entre deux notes du boss (ms), un nombre
 * entier de temps de sa musique. Non arrondie : les notes tombent pile sur le temps.
 */
export const challengeIntervalMs = (challenge: Pick<Challenge, 'song' | 'beatsPerNote'>): number =>
  beatMsOf(challenge) * challenge.beatsPerNote

/** Les notes bonus remplacent une note du boss, sur le temps (voir `CHALLENGE_RULES`). */
export const challengeOnBeat = (challenge: Pick<Challenge, 'song' | 'beatsPerNote'>): boolean =>
  challengeIntervalMs(challenge) < CHALLENGE_RULES.onBeatBelowMs

/** Deux notes successives jamais sur la même case (voir `CHALLENGE_RULES`). */
export const challengeDistinctFret = (
  challenge: Pick<Challenge, 'song' | 'beatsPerNote'>,
): boolean => challengeIntervalMs(challenge) < CHALLENGE_RULES.distinctFretBelowMs

/** Chance d'une note bonus dans ce challenge. */
export const challengeBonusChance = (challenge: Pick<Challenge, 'twists'>): number =>
  challenge.twists.bonusChance ?? BOSS_RULES.bonus.chance

/**
 * Vie du boss d'un challenge : les réussites qu'il faut pour un combat sans
 * faute de `flawlessSeconds`. Sur le temps, les notes bonus prennent la place
 * d'une part des notes du boss, qui sont d'autant moins nombreuses. Jamais
 * moins que les boss de la campagne (`CHALLENGE_RULES.minBossLife`).
 */
export function challengeBossLife(
  challenge: Pick<Challenge, 'song' | 'beatsPerNote' | 'flawlessSeconds' | 'twists'>,
): number {
  const slots = (challenge.flawlessSeconds * 1000) / challengeIntervalMs(challenge)
  const share = challengeOnBeat(challenge) ? 1 - challengeBonusChance(challenge) : 1
  return Math.max(CHALLENGE_RULES.minBossLife, Math.round(slots * share))
}

/** Durée d'une note tenue (ms) : `holdBeats` temps, sinon deux notes de la cadence. */
export const challengeHoldMs = (
  challenge: Pick<Challenge, 'song' | 'beatsPerNote' | 'twists'>,
): number =>
  Math.round(beatMsOf(challenge) * (challenge.twists.holdBeats ?? 2 * challenge.beatsPerNote))

/**
 * Réglages du boss d'un challenge, à la vitesse de défilement `speedPercent`
 * choisie dans les réglages : ceux de `BOSS_RULES`, sauf la cadence, calée sur
 * le tempo, la vie du boss, et les singularités du challenge. Ils servent à
 * la partition comme au jugement.
 */
export function challengeRules(
  challenge: Challenge,
  speedPercent: number = BOSS_SPEED.default,
): BossRules & ChartRules {
  const { twists } = challenge
  return {
    ...BOSS_RULES,
    bossLife: challengeBossLife(challenge),
    travelMs: bossTravelAt(BOSS_RULES.travelMs, speedPercent),
    intervalMs: challengeIntervalMs(challenge),
    reachFrets: twists.reachFrets ?? BOSS_RULES.reachFrets,
    distinctFret: challengeDistinctFret(challenge),
    bonus: {
      ...BOSS_RULES.bonus,
      chance: challengeBonusChance(challenge),
      travelMs: bossTravelAt(BOSS_RULES.bonus.travelMs, speedPercent),
      onBeat: challengeOnBeat(challenge),
    },
    hold: {
      ...BOSS_RULES.hold,
      chance: twists.holdChance ?? BOSS_RULES.hold.chance,
      durationMs: challengeHoldMs(challenge),
    },
  }
}

/** Terrain du boss d'un challenge, sous la forme d'un niveau : ses cordes, ses cases. */
export function challengeLevel(challenge: Challenge): LevelConfig {
  return {
    id: `challenge-${challenge.id}`,
    number: 0,
    title: challenge.name,
    targetCount: challengeBossLife(challenge),
    durationMs: challenge.flawlessSeconds * 1000,
    frets: challenge.terrain.frets,
    strings: challenge.terrain.strings,
    ...(challenge.terrain.naturalsOnly ? { naturalsOnly: true } : {}),
  }
}
