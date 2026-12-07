import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'

import { cn } from '@/lib/utils'
import { ease } from '@/theme/motion'
import {
  IMPACT_BUDGETS,
  ImpactRenderer,
  impactHalfExtent,
  impactQuality,
  type ImpactQuality,
} from '../impact/engine'
import { resolveVariant, type ResolvedImpactTuning } from '../impact/config'
import { getForcedVariant, getImpactFps, getImpactTuning, pickVariant } from '../impact/store'
import { hitTier, type HitTier } from '../impact/tiers'
import {
  REVEAL_CENTERED,
  REVEAL_PILL,
  RevealCombo,
  comboScaleFor,
  labelFontSize,
  revealExit,
  revealPillStyle,
} from '../kit'
import type { RevealEffect, RevealEffectProps } from '../types'

/**
 * « Impact de frappe » : la seule révélation des bonnes réponses. Son ampleur
 * suit le temps de réaction (`hitTier`) : éclat sobre pour une réponse lente,
 * croix, nova dorée, puis déflagration cyan pour un coup critique. Chaque
 * palier a trois variations, tirées au hasard sans répéter la précédente.
 * La note jouée s'affiche au cœur de l'impact.
 *
 * Réglages : `impact/config.ts`, retouchables dans le lab (barre latérale).
 */

/** Palier d'une bonne réponse sans temps de réaction (lab, cas limites). */
const DEFAULT_TIER: HitTier = 'slash'

/** Texte sombre lisible sur les couleurs vives des paliers. */
const LABEL_INK = '#0b1014'

let quality: ImpactQuality | null = null
function HitImpact({
  label,
  x,
  y,
  markerSize,
  intensity,
  streak,
  reactionMs,
  seed,
  budgetMs,
  onComplete,
}: RevealEffectProps) {
  const tier = hitTier(reactionMs) ?? DEFAULT_TIER
  // Réglages et variation figés au déclenchement : retoucher le lab n'altère pas une frappe en cours.
  const [tuning] = useState<ResolvedImpactTuning>(() =>
    resolveVariant(getImpactTuning()[tier], pickVariant(tier, seed, getForcedVariant())),
  )
  const exit = useMemo(() => revealExit(budgetMs), [budgetMs])
  const half = impactHalfExtent(markerSize, tuning)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // Terminé quand l'étiquette s'est effacée et que l'impact s'est éteint.
  const done = useRef({ label: false, impact: false, called: false })
  const callback = useRef(onComplete)
  useEffect(() => {
    callback.current = onComplete
  })
  const [settle] = useState(() => (part: 'label' | 'impact') => {
    const state = done.current
    state[part] = true
    if (state.label && state.impact && !state.called) {
      state.called = true
      callback.current()
    }
  })

  useEffect(() => {
    const timer = window.setTimeout(() => settle('label'), exit.lifetimeMs)
    return () => window.clearTimeout(timer)
  }, [exit.lifetimeMs, settle])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      settle('impact')
      return
    }
    quality ??= impactQuality()
    const renderer = new ImpactRenderer(
      canvas,
      {
        tier,
        tuning,
        markerSize,
        intensity,
        seed,
        budget: IMPACT_BUDGETS[quality],
        fps: getImpactFps(),
      },
      () => settle('impact'),
    )
    renderer.play()
    return () => renderer.dispose()
  }, [tier, tuning, markerSize, intensity, seed, settle])

  const fontSize = labelFontSize(markerSize)
  const rank = ['spark', 'slash', 'nova', 'surge'].indexOf(tier)
  const glowPx = 10 + 8 * rank + 10 * intensity
  // Plus la frappe est rapide, plus l'étiquette jaillit fort.
  const overshoot = 1.15 + 0.12 * rank
  // Écart du multiplicateur selon la série, comme dans les autres révélations.
  const comboScale = comboScaleFor(streak)

  return (
    <div
      data-slot="reveal-effect"
      data-effect="hit-impact"
      data-tier={tier}
      data-variant={tuning.variant}
      className="pointer-events-none absolute size-0 overflow-visible"
      style={{ left: x, top: y }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        data-slot="hit-impact"
        className="absolute"
        style={{ left: -half, top: -half, width: half * 2, height: half * 2 }}
      />
      <motion.div
        data-slot="reveal-label"
        className={cn(REVEAL_CENTERED, 'w-max')}
        style={{ fontSize }}
        initial={{ opacity: 1 }}
        animate={{ opacity: [1, 1, 0] }}
        transition={exit.transition}
      >
        <motion.span
          data-slot="reveal-label-pill"
          className={REVEAL_PILL}
          style={revealPillStyle(tuning.color, LABEL_INK, glowPx, 80)}
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: [0.4, overshoot, 1], opacity: 1 }}
          transition={{
            duration: 0.26 / Math.max(0.25, tuning.speed),
            times: [0, 0.45, 1],
            ease: [ease.outQuart, ease.outBack],
            opacity: { duration: 0.06 },
          }}
        >
          {label}
        </motion.span>
        <RevealCombo
          streak={streak}
          color={tuning.color}
          colorForeground={LABEL_INK}
          className="-translate-x-[35%] -translate-y-[62%]"
          style={{ originX: 0.1, originY: 0.9 }}
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: [0, comboScale * 1.3, comboScale], opacity: 1 }}
          transition={{ delay: 0.08, duration: 0.22, times: [0, 0.45, 1] }}
        />
      </motion.div>
    </div>
  )
}

export const hitImpactEffect: RevealEffect = {
  id: 'hit-impact',
  name: 'Impact de frappe',
  outcomes: ['correct'],
  maxDurationMs: 4000,
  Component: HitImpact,
}
