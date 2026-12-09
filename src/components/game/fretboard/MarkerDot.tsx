import { useState, type ReactNode } from 'react'
import { motion, type Transition } from 'motion/react'

import { consumableLook } from '@/components/inventory/looks'
import type { ConsumableId } from '@/game/items/catalog'
import { cn } from '@/lib/utils'
import { duration, ease } from '@/theme/motion'

/**
 * Apparition : le point jaillit, dépasse une seule fois sa taille puis s'y
 * pose, le tout en moins de 0,2 s. Pas d'oscillation : un ressort qui
 * tremblait obligeait à attendre pour lire la position.
 */
const GROW_PEAK = 1.3
const GROW_IN: Transition = {
  duration: 0.18,
  times: [0, 0.5, 1],
  ease: [ease.outQuart, ease.inOut],
}
/** Disparition éclair : un effet de révélation prend le relais au même endroit. */
const EXIT: Transition = { duration: duration.instant, ease: ease.inQuad }
/** Respiration du halo : faible amplitude, en boucle. */
const PULSE: Transition = { duration: duration.pulse, ease: ease.inOut, repeat: Infinity }
/** Étincelles de la triade : chacune part du point, s'éloigne et s'éteint, en boucle décalée. */
const SPARK_COUNT = 8
const SPARK_SECONDS = 1.5

const CENTERED = { transformBox: 'fill-box', transformOrigin: 'center' } as const

interface MarkerDotProps {
  cx: number
  cy: number
  r: number
  /** Identifiant du dégradé de halo (défini une fois par le parent, couleur `--marker-halo`). */
  haloId: string
  /** Identifiant du dégradé de lueur de la triade (couleur `--triad-glow`). */
  triadGlowId?: string
  /** Identifiant du dégradé de lueur violette des héros (couleur `--boss-violet-glow`). */
  violetGlowId?: string
  /**
   * `assist` : note du coup de pouce, cerclée d'un anneau ambré (`--assist`) ;
   * `triad` : note d'une triade, nimbée de vert acide et semée d'étincelles (`--triad`) ;
   * `boss` : nimbée du violet des boss (`--boss-violet-glow`) : case fragile de
   * Nightmares Bearer, note double d'Aura Crusher.
   */
  variant?: 'default' | 'assist' | 'triad' | 'boss'
  /**
   * Temps imparti pour répondre (ms) : un anneau vert acide se vide autour du
   * point, depuis midi et dans le sens des aiguilles d'une montre. Il renseigne,
   * donc il s'écoule aussi quand les animations sont réduites.
   */
  countdownMs?: number
  /**
   * Échéance du délai, sur l'horloge `performance.now()` : l'anneau part de la
   * part qui reste (le point apparaît un rendu après le départ du moteur) et
   * se vide pile à l'échéance. Défaut : au montage + `countdownMs`.
   */
  countdownEndsAt?: number
  /** Délai écoulé : l'anneau, vide, passe au gris (le « ×2 » est perdu). */
  countdownSpent?: boolean
  /**
   * Teinte de l'anneau : `bonus` (vert acide) pour les anneaux bonus (triade,
   * gamme, héros) ; `guardian` (rouge pourpre) pour celui d'un gardien.
   */
  countdownTone?: 'bonus' | 'guardian'
  /** Note au cœur (partie à vies) : un petit cœur gravite autour du point. */
  heart?: boolean
  /** Butin : ce consommable gravite autour du point. */
  loot?: ConsumableId
  reduceMotion: boolean
}

/** Cœur unitaire, centré sur l'origine, d'environ 1,2 de large. */
const HEART_PATH =
  'M0 0.45C-0.15 0.3-0.6 0.05-0.6-0.2C-0.6-0.45-0.4-0.55-0.25-0.55C-0.12-0.55-0.03-0.47 0-0.38C0.03-0.47 0.12-0.55 0.25-0.55C0.4-0.55 0.6-0.45 0.6-0.2C0.6 0.05 0.15 0.3 0 0.45Z'
/** Un tour d'orbite (s). */
const ORBIT_SECONDS = 2.4

/**
 * Petit objet en orbite autour du point (cœur, butin), centré sur l'origine
 * dans `children`. La rotation est confiée au navigateur (`animateTransform`,
 * sans calcul par image côté React) : l'objet tourne autour du point et, en
 * sens inverse sur lui-même, reste droit. Animations réduites : il se pose,
 * immobile, en haut à droite du point.
 */
function Orbiting({
  cx,
  cy,
  r,
  slot,
  reduceMotion,
  children,
}: {
  cx: number
  cy: number
  r: number
  slot: string
  reduceMotion: boolean
  children: ReactNode
}) {
  const orbit = r * 2.3
  const angle = -Math.PI / 4
  if (reduceMotion) {
    return (
      <g
        data-slot={slot}
        transform={`translate(${cx + Math.cos(angle) * orbit} ${cy + Math.sin(angle) * orbit})`}
      >
        {children}
      </g>
    )
  }
  return (
    <g data-slot={slot}>
      <animateTransform
        attributeName="transform"
        type="rotate"
        from={`0 ${cx} ${cy}`}
        to={`360 ${cx} ${cy}`}
        dur={`${ORBIT_SECONDS}s`}
        repeatCount="indefinite"
      />
      <g transform={`translate(${cx} ${cy - orbit})`}>
        <g>
          <animateTransform
            attributeName="transform"
            type="rotate"
            from="0"
            to="-360"
            dur={`${ORBIT_SECONDS}s`}
            repeatCount="indefinite"
          />
          {children}
        </g>
      </g>
    </g>
  )
}

/** Cœur d'une note au cœur. */
function HeartGlyph({ r }: { r: number }) {
  return (
    <path
      d={HEART_PATH}
      transform={`scale(${r * 1.4})`}
      className="fill-feedback-error stroke-background"
      strokeWidth={0.12}
    />
  )
}

/** Butin : pastille aux couleurs du consommable, son icône au centre (aussi sur les fantômes du boss). */
export function LootGlyph({ r, id }: { r: number; id: ConsumableId }) {
  const look = consumableLook(id)
  const Icon = look.icon
  const radius = r * 1.0
  const icon = radius * 1.25
  return (
    <g data-loot={id}>
      <circle
        r={radius}
        className={cn(look.orbit.fill, 'stroke-background')}
        strokeWidth={r * 0.12}
      />
      <Icon
        x={-icon / 2}
        y={-icon / 2}
        width={icon}
        height={icon}
        strokeWidth={2.4}
        className={look.orbit.icon}
        aria-hidden
      />
    </g>
  )
}

/** Étincelles vert acide autour d'une note de triade. */
function TriadSparks({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return Array.from({ length: SPARK_COUNT }, (_, i) => {
    // Répartition régulière, légèrement désaxée pour ne pas paraître mécanique.
    const angle = (i / SPARK_COUNT) * Math.PI * 2 + (i % 2 === 0 ? 0.25 : -0.15)
    const travel = r * (1.5 + (i % 3) * 0.4)
    return (
      <motion.circle
        key={i}
        data-slot="fretboard-marker-spark"
        cx={cx + Math.cos(angle) * r * 1.1}
        cy={cy + Math.sin(angle) * r * 1.1}
        r={r * (i % 3 === 0 ? 0.22 : 0.14)}
        className="fill-triad"
        initial={{ opacity: 0, x: 0, y: 0 }}
        animate={{ opacity: [0, 1, 0], x: Math.cos(angle) * travel, y: Math.sin(angle) * travel }}
        transition={{
          duration: SPARK_SECONDS,
          ease: ease.outQuart,
          repeat: Infinity,
          delay: (i * SPARK_SECONDS) / SPARK_COUNT,
        }}
      />
    )
  })
}

/** Le point à deviner. À monter dans `AnimatePresence`, clé = identifiant de la note. */
export function MarkerDot({
  cx,
  cy,
  r,
  haloId,
  triadGlowId,
  violetGlowId,
  variant = 'default',
  countdownMs,
  countdownEndsAt,
  countdownTone = 'bonus',
  countdownSpent = false,
  heart = false,
  loot,
  reduceMotion,
}: MarkerDotProps) {
  // Part du délai qui reste au montage, figée : l'anneau s'en vide jusqu'à l'échéance.
  const [remaining] = useState(() =>
    countdownMs && countdownEndsAt !== undefined
      ? Math.min(1, Math.max(0, (countdownEndsAt - performance.now()) / countdownMs))
      : 1,
  )
  const ring = r * 1.5
  // L'anneau part de midi, en haut du point.
  const top = { x: cx, y: cy - ring }
  const bottom = { x: cx, y: cy + ring }
  return (
    <motion.g
      data-slot="fretboard-marker"
      data-variant={variant}
      style={CENTERED}
      initial={reduceMotion ? { opacity: 0 } : { scale: 0 }}
      animate={{
        scale: reduceMotion ? 1 : [0, GROW_PEAK, 1],
        opacity: 1,
        transition: reduceMotion ? { duration: duration.fast } : GROW_IN,
      }}
      exit={{ scale: 0.4, opacity: 0, transition: EXIT }}
    >
      {variant === 'triad' && triadGlowId && (
        <motion.circle
          data-slot="fretboard-marker-triad-glow"
          cx={cx}
          cy={cy}
          r={r * 3.2}
          fill={`url(#${triadGlowId})`}
          style={CENTERED}
          animate={reduceMotion ? undefined : { scale: [1, 1.15, 1], opacity: [0.75, 1, 0.75] }}
          transition={PULSE}
        />
      )}
      {variant === 'triad' && !reduceMotion && <TriadSparks cx={cx} cy={cy} r={r} />}
      {variant === 'boss' && violetGlowId && (
        <motion.circle
          data-slot="fretboard-marker-boss-glow"
          cx={cx}
          cy={cy}
          r={r * 3.2}
          fill={`url(#${violetGlowId})`}
          style={CENTERED}
          animate={reduceMotion ? undefined : { scale: [1, 1.15, 1], opacity: [0.75, 1, 0.75] }}
          transition={PULSE}
        />
      )}
      <motion.circle
        data-slot="fretboard-marker-halo"
        cx={cx}
        cy={cy}
        r={r * 1.75}
        fill={`url(#${haloId})`}
        style={CENTERED}
        animate={reduceMotion ? undefined : { scale: [1, 1.12, 1], opacity: [0.7, 1, 0.7] }}
        transition={PULSE}
      />
      <circle
        data-slot="fretboard-marker-shadow"
        cx={cx}
        cy={cy + r * 0.14}
        r={r}
        className="fill-fretboard-shadow"
        fillOpacity={0.8}
      />
      {variant === 'assist' && (
        <circle
          data-slot="fretboard-marker-assist"
          cx={cx}
          cy={cy}
          r={r * 1.45}
          fill="none"
          className="stroke-assist"
          strokeWidth={r * 0.3}
        />
      )}
      {countdownMs !== undefined && (
        <g data-slot="fretboard-marker-countdown">
          {/* Gorge sombre : l'arc restant tranche sur la lueur verte, la part écoulée
              aussi. Le délai écoulé, elle passe au gris : l'anneau est perdu. */}
          <circle
            data-slot="fretboard-marker-countdown-track"
            data-spent={countdownSpent || undefined}
            cx={cx}
            cy={cy}
            r={ring}
            fill="none"
            className={cn(
              'transition-[stroke] duration-300',
              countdownSpent
                ? 'stroke-muted-foreground'
                : countdownTone === 'guardian'
                  ? 'stroke-guardian-ring-foreground'
                  : 'stroke-triad-foreground',
            )}
            strokeWidth={r * 0.4}
          />
          <motion.path
            // Deux demi-cercles depuis midi (à l'écran), dans le sens antihoraire :
            // en se rétractant, l'arc restant recule dans le sens des aiguilles
            // d'une montre, comme balayé par une trotteuse.
            d={`M ${top.x} ${top.y} A ${ring} ${ring} 0 1 0 ${bottom.x} ${bottom.y} A ${ring} ${ring} 0 1 0 ${top.x} ${top.y}`}
            fill="none"
            className={countdownTone === 'guardian' ? 'stroke-guardian-ring' : 'stroke-triad'}
            strokeWidth={r * 0.24}
            initial={{ pathLength: remaining }}
            animate={{ pathLength: 0 }}
            transition={{ duration: (remaining * countdownMs) / 1000, ease: 'linear' }}
          />
        </g>
      )}
      <circle
        data-slot="fretboard-marker-dot"
        cx={cx}
        cy={cy}
        r={r}
        className="fill-marker stroke-marker-outline"
        strokeWidth={r * 0.08}
      />
      {heart && (
        <Orbiting cx={cx} cy={cy} r={r} slot="fretboard-marker-heart" reduceMotion={reduceMotion}>
          <HeartGlyph r={r} />
        </Orbiting>
      )}
      {loot && (
        <Orbiting cx={cx} cy={cy} r={r} slot="fretboard-marker-loot" reduceMotion={reduceMotion}>
          <LootGlyph r={r} id={loot} />
        </Orbiting>
      )}
    </motion.g>
  )
}
