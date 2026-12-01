import {
  Coins,
  Columns3,
  Crosshair,
  Drum,
  Heart,
  Music2,
  Skull,
  Timer,
  Zap,
  type LucideIcon,
} from 'lucide-react'

import { COMBO_RULES, GUARDIAN_RULES } from '@/game/config'
import type { LevelConfig } from '@/game/levels/levels'

/** Une règle propre à un niveau, telle que l'annoncent sa carte et son écran de départ. */
export interface LevelRule {
  id: string
  icon: LucideIcon
  title: string
  text: string
  /** Règle d'un gardien : elle prend l'orangé du combo en feu. */
  fire?: boolean
}

const count = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`

const SECONDS = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
/** Durée en secondes, sans décimale superflue (« 5 s », « 4,9 s »). */
const seconds = (ms: number) => `${SECONDS.format(ms / 1000)} s`

/**
 * Règles d'un niveau, dans l'ordre où les annoncer : le gardien d'abord, puis
 * chacun de ses ressorts. Vide pour un niveau ordinaire.
 */
export function levelRules(level: LevelConfig): LevelRule[] {
  const rules: LevelRule[] = []
  const m = level.modifiers ?? {}
  if (level.guardian) {
    rules.push({
      id: 'guardian',
      icon: Skull,
      title: 'Gardien',
      text: `Sous combo, après ${GUARDIAN_RULES.fire.streak} bonnes réponses d’affilée, le combo s’enflamme : chaque note vaut le triple. Sa première victoire rapporte ${GUARDIAN_RULES.bonusCoins.toLocaleString('fr-FR')} pièces de plus.`,
      fire: true,
    })
  }
  if (m.focus) {
    rules.push(
      'share' in m.focus
        ? {
            id: 'focus',
            icon: Crosshair,
            title: 'Points faibles',
            text: `Les notes tombent dans la moitié la plus fragile de tes cases (écran Statistiques), cases jamais jouées comprises.`,
          }
        : {
            id: 'focus',
            icon: Crosshair,
            title: 'Angles morts',
            text: `Les notes tombent dans tes ${m.focus.count} cases les plus fragiles (écran Statistiques).`,
          },
    )
  }
  if (m.ringMs !== undefined) {
    rules.push({
      id: 'ring',
      icon: Timer,
      title: 'Anneau',
      text: `${seconds(m.ringMs)} par note : l’anneau vide, la note est manquée et compte comme une erreur.`,
    })
  }
  if (m.sections?.length) {
    rules.push({
      id: 'sections',
      icon: Columns3,
      title: 'Révision',
      text: `Cases ${m.sections.map((s) => `${s.min} à ${s.max}`).join(', puis ')} : ${seconds(level.durationMs / m.sections.length)} chacune.`,
    })
  }
  if (m.fullScale) {
    rules.push({
      id: 'scale',
      icon: Music2,
      title: 'Gamme majeure',
      text: 'Une triade réussie ouvre la gamme complète, majeure ou mineure naturelle : trois notes par corde.',
    })
  }
  if (m.metronome) {
    rules.push({
      id: 'metronome',
      icon: Drum,
      title: 'Métronome',
      text: `Une note toutes les ${seconds(m.metronome.intervalMs)}, à trouver en ${seconds(m.metronome.windowMs)} ; sinon, elle est manquée. Pas de triade : rien ne rompt la cadence.`,
    })
  }
  if (m.lives !== undefined) {
    rules.push({
      id: 'lives',
      icon: Heart,
      title: `${count(m.lives, 'vie')}`,
      text: `La ${m.lives === 3 ? 'troisième' : `${m.lives}e`} erreur, note manquée comprise, met fin à la partie.`,
    })
  }
  if (m.coinMultiplier !== undefined) {
    rules.push({
      id: 'coins',
      icon: Coins,
      title: 'Répit',
      text: `Plus lent, et les pièces du score sont multipliées par ${m.coinMultiplier}.`,
    })
  }
  if (m.comboBonusMs !== undefined) {
    rules.push({
      id: 'combo',
      icon: Zap,
      title: 'Répit',
      text: `Plus lent, et le combo tient ${seconds(COMBO_RULES.durationMs + m.comboBonusMs)} au lieu de ${seconds(COMBO_RULES.durationMs)}.`,
    })
  }
  return rules
}
