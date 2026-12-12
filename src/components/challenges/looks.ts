import type { CSSProperties } from 'react'
import {
  Ban,
  Hourglass,
  MoveHorizontal,
  Ruler,
  Shuffle,
  Sparkles,
  Waves,
  type LucideIcon,
} from 'lucide-react'

import { BOSS_RULES, NOTATION } from '@/game/config'
import {
  challengeBonusChance,
  challengeDistinctFret,
  challengeHoldMs,
  challengeIntervalMs,
  type Challenge,
  type ChallengeGrade,
} from '@/game/challenges'
import { noteName } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'

/** Couleur d'une difficulté, posée en variable `--grade` (voir les jetons `--grade-*`). */
export const gradeStyle = (grade: ChallengeGrade): CSSProperties =>
  ({ '--grade': `var(--grade-${grade})` }) as CSSProperties

/** Singularité d'un challenge, rappelée d'une icône et de quelques mots. */
export interface ChallengeTrait {
  id: string
  icon: LucideIcon
  label: string
}

/** Nom d'une corde à vide, comme sur l'écran du monde (« Mi grave », « La »…). */
function stringName(stringIndex: number): string {
  const name = noteName(pitchClassAt(STANDARD_TUNING, stringIndex, 0), NOTATION)
  if (stringIndex === 0) return `${name} grave`
  if (stringIndex === STANDARD_TUNING.strings.length - 1) return `${name} aigu`
  return name
}

/** Durée en mesures ou en temps, en toutes lettres (« une mesure », « deux temps »). */
function beatsLabel(beats: number): string {
  if (beats % 4 === 0) return beats === 4 ? 'une mesure' : `${beats / 4} mesures`
  return beats === 1 ? 'un temps' : beats === 2 ? 'deux temps' : `${beats} temps`
}

/** Cadence d'un challenge, en toutes lettres (« une note par temps », « une note par mesure »). */
export function cadenceLabel(challenge: Pick<Challenge, 'beatsPerNote'>): string {
  const { beatsPerNote: beats } = challenge
  if (beats === 1) return 'une note par temps'
  if (beats === 4) return 'une note par mesure'
  return `une note tous les ${beatsLabel(beats)}`
}

/** Écart entre deux notes, en secondes (« 0,63 s »). */
export function cadenceSeconds(challenge: Pick<Challenge, 'song' | 'beatsPerNote'>): string {
  const seconds = challengeIntervalMs(challenge) / 1000
  return `${seconds.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} s`
}

/**
 * Ce qui distingue un challenge des boss de la campagne : son terrain, ses
 * notes tenues, ses notes bonus, l'écart entre ses notes.
 */
export function challengeTraits(challenge: Challenge): ChallengeTrait[] {
  const { terrain, twists } = challenge
  const traits: ChallengeTrait[] = []
  if (terrain.strings.length < STANDARD_TUNING.strings.length) {
    traits.push({
      id: 'strings',
      icon: Waves,
      label: `Cordes ${terrain.strings.map(stringName).join(', ')}`,
    })
  }
  if (terrain.frets.min > 1 || terrain.frets.max < 12) {
    traits.push({
      id: 'frets',
      icon: Ruler,
      label: `Cases ${terrain.frets.min} à ${terrain.frets.max}`,
    })
  }
  if (terrain.naturalsOnly) traits.push({ id: 'naturals', icon: Ban, label: 'Aucun dièse' })
  if ((twists.holdChance ?? BOSS_RULES.hold.chance) > BOSS_RULES.hold.chance) {
    const beats = Math.round(challengeHoldMs(challenge) / (60_000 / challenge.song.bpm))
    traits.push({
      id: 'holds',
      icon: Hourglass,
      label: `Notes tenues en nombre, ${beatsLabel(beats)}`,
    })
  }
  if (challengeBonusChance(challenge) > BOSS_RULES.bonus.chance) {
    traits.push({ id: 'bonus', icon: Sparkles, label: 'Pluie de notes bonus' })
  }
  if ((twists.reachFrets ?? BOSS_RULES.reachFrets) > BOSS_RULES.reachFrets) {
    traits.push({
      id: 'reach',
      icon: MoveHorizontal,
      label: `Sauts jusqu’à ${twists.reachFrets} cases`,
    })
  }
  if (challengeDistinctFret(challenge)) {
    traits.push({ id: 'distinct', icon: Shuffle, label: 'Jamais deux fois la même case' })
  }
  return traits
}
