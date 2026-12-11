import {
  Coins,
  Columns3,
  Crosshair,
  Gauge,
  Heart,
  Music2,
  PackageOpen,
  Skull,
  Timer,
  Zap,
  type LucideIcon,
} from 'lucide-react'

import type { ArcadePace } from '@/game/arcade'
import { COMBO_RULES, GUARDIAN_RULES } from '@/game/config'
import { isUntimed } from '@/game/engine/modifiers'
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

/** Rang d'une erreur, en toutes lettres. */
const ORDINAL_WORDS: Record<number, string> = { 3: 'troisième', 4: 'quatrième', 5: 'cinquième' }

const SECONDS = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
/** Durée en secondes, sans décimale superflue (« 5 s », « 4,9 s »). */
const seconds = (ms: number) => `${SECONDS.format(ms / 1000)} s`
/** Part en pour cent, à la française (« 10 % »). */
const percent = (share: number) => `${Math.round(share * 100)}\u00a0%`

/**
 * Règles d'un niveau, dans l'ordre où les annoncer : le gardien d'abord, puis
 * chacun de ses ressorts. Vide pour un niveau ordinaire. `looted` : gardien
 * déjà vaincu, dont le butin est remporté (plus de prime, seulement le score).
 */
export function levelRules(
  level: LevelConfig,
  { looted = false }: { looted?: boolean } = {},
): LevelRule[] {
  const rules: LevelRule[] = []
  const m = level.modifiers ?? {}
  if (level.guardian) {
    const fire = `Sous combo, après ${GUARDIAN_RULES.fire.streak} bonnes réponses d’affilée, le combo s’enflamme : chaque note vaut le triple.`
    const loot = `Sa première victoire rapporte ${GUARDIAN_RULES.bonusCoins.toLocaleString('fr-FR')} pièces de plus ; rejoué ensuite, il ne verse plus que les pièces du score.`
    rules.push({
      id: 'guardian',
      icon: Skull,
      title: 'Gardien',
      text: looted ? fire : `${fire} ${loot}`,
      fire: true,
    })
    if (looted) {
      rules.push({
        id: 'looted',
        icon: PackageOpen,
        title: 'Butin déjà remporté',
        text: 'Tu as déjà vaincu ce gardien : rejoué, il ne verse plus que les pièces du score, sans prime de gardien ni d’étoiles.',
      })
    }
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
      text: `${seconds(m.ringMs)} par note : l’anneau vide, la note est manquée et compte comme une erreur. Pas de chrono : seules tes vies peuvent mettre fin à la partie.`,
    })
  }
  if (m.sections?.length) {
    rules.push({
      id: 'sections',
      icon: Columns3,
      title: 'Révision',
      text: `Cases ${m.sections.map((s) => `${s.min} à ${s.max}`).join(', puis ')} : ${
        isUntimed(level)
          ? `${count(Math.round(level.targetCount / m.sections.length), 'note')} environ`
          : seconds(level.durationMs / m.sections.length)
      } chacune.`,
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
  if (m.lives !== undefined) {
    rules.push({
      id: 'lives',
      icon: Heart,
      title: `${count(m.lives, 'vie')}`,
      text: `La ${ORDINAL_WORDS[m.lives] ?? `${m.lives}e`} erreur, note manquée comprise, met fin à la partie. Une note entourée d’un petit cœur rend une vie perdue.`,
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

/** Allure de l'arcade ramenée dans les bornes du jeu : on le dit, faute de quoi le calcul tomberait faux. */
const BOUNDS = {
  fastest: ' (plancher du jeu)',
  slowest: ' (plafond du jeu)',
  none: '',
} as const

/**
 * Règle d'une partie d'arcade, annoncée sur son panneau de départ : l'allure
 * visée, et d'où elle vient (le temps moyen et la réussite du joueur, ou,
 * faute de réponses, l'allure d'entrée de son palier).
 */
export function arcadeRules(pace: ArcadePace): LevelRule[] {
  const { averageMs, accuracy } = pace
  return [
    {
      id: 'arcade',
      icon: Gauge,
      title: 'Arcade',
      text:
        pace.source === 'average' && averageMs !== null && accuracy !== null
          ? `Calée sur ton allure, erreurs comprises (écran Statistiques) : ${seconds(averageMs)} de réaction moyenne et ${percent(accuracy)} de réussite, soit ${seconds(pace.reactionMs)} par note trouvée${BOUNDS[pace.bound ?? 'none']}. Chaque partie affine ces mesures et recale la suivante.`
          : `Pas encore assez de réponses pour mesurer ton allure : celle d’entrée de ton palier, ${seconds(pace.reactionMs)} par note, en attendant. Chaque partie l’affine et recale la suivante.`,
    },
  ]
}
