import { formatSeconds } from '@/components/game/hud'
import { NOTATION } from '@/game/config'
import type { NeckLayout } from '@/game/fretboard/geometry'
import { noteName } from '@/game/music/notes'
import { pitchClassAt, stringNumber } from '@/game/music/tuning'
import type { BoardPosition, Mastery, MasteryLevel } from '@/game/stats'

export const LEVEL_LABEL: Record<MasteryLevel, string> = {
  unplayed: 'Pas encore jouée',
  unsettled: 'À confirmer',
  weak: 'Fragile',
  learning: 'En progrès',
  mastered: 'Maîtrisée',
}

const PERCENT = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 0 })
export const formatPercent = (share: number) => PERCENT.format(share)

/**
 * Couleur d'une maîtrise (0 → 1) : rouge pour une case fragile, ambre en
 * progrès, vert une fois maîtrisée, mêlés en OKLab pour un dégradé régulier.
 */
export function heatColor(score: number): string {
  const t = Math.min(1, Math.max(0, score))
  const mix = (from: string, to: string, k: number) =>
    `color-mix(in oklab, var(${from}) ${Math.round((1 - k) * 100)}%, var(${to}))`
  return t < 0.5
    ? mix('--heat-weak', '--heat-mid', t / 0.5)
    : mix('--heat-mid', '--heat-strong', (t - 0.5) / 0.5)
}

/** Nom d'une case : sa note, sa corde (numérotée comme sur la guitare) et sa case. */
export function positionName(layout: NeckLayout, { stringIndex, fret }: BoardPosition): string {
  const note = noteName(pitchClassAt(layout.tuning, stringIndex, fret), NOTATION)
  return `${note}, corde ${stringNumber(layout.tuning, stringIndex)}, case ${fret}`
}

/** Bilan chiffré d'une case : réponses récentes, réussite, temps moyen. */
export function masteryFacts(mastery: Mastery): string {
  const facts = [
    `${mastery.samples} réponse${mastery.samples > 1 ? 's' : ''} récente${mastery.samples > 1 ? 's' : ''}`,
    `${formatPercent(mastery.accuracy)} justes`,
  ]
  if (mastery.averageMs !== null) facts.push(`${formatSeconds(mastery.averageMs)} en moyenne`)
  return facts.join(' · ')
}
