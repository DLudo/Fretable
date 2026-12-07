import type { HitTier } from './tiers'

/**
 * Réglages des impacts de frappe, un jeu par palier. Ils se règlent à la main
 * dans le lab d'effets (`/?lab`, barre latérale), qui permet de copier le
 * résultat pour le reporter ici.
 */

/** Variation d'un palier : seuls les détails changent, la signature reste la même. */
export interface ImpactVariant {
  /** Facteur sur la longueur des traits (aiguilles, lames, rayons). */
  lineLength: number
  /** Facteur sur le diamètre des anneaux et des ondes. */
  ringSize: number
  /** Facteur sur la dispersion des particules (vitesse de départ). */
  spread: number
  /** Branches ou rayons ajoutés (ou retirés) au nombre du palier. */
  raysDelta: number
  /** Décalage de rotation de la figure (degrés). */
  twist: number
}

/** Courbe de croissance des formes (anneaux, étoiles, lames, rayons, nuage). */
export const IMPACT_EASES = [
  'linear',
  'outSine',
  'outCubic',
  'outQuart',
  'outExpo',
  'outBack',
] as const
export type ImpactEase = (typeof IMPACT_EASES)[number]

export const EASE_NAMES: Record<ImpactEase, string> = {
  linear: 'Linéaire',
  outSine: 'Douce (sine)',
  outCubic: 'Décélérée (cubic)',
  outQuart: 'Décélérée forte (quart)',
  outExpo: 'Explosive (expo)',
  outBack: 'Rebond (back)',
}

export interface ImpactTierTuning {
  /** Couleur principale (hex). */
  color: string
  /** Couleur du cœur et des flashs (hex) : un blanc teinté. */
  core: string
  /** Vitesse de lecture : 1 nominal, 2 deux fois plus vite. */
  speed: number
  /** Échelle d'ensemble (1 = taille nominale, relative au repère de note). */
  scale: number
  /** Nombre de particules : 0 aucune, 1 nominal, 2 le double. */
  complexity: number
  /** Dispersion des particules (vitesse de départ). */
  spread: number
  /** Intensité du flash central (0 à 2). */
  glow: number
  /** Longueur des traits (aiguilles, lames, rayons). */
  lineLength: number
  /** Diamètre des anneaux et ondes. */
  ringSize: number
  /** Épaisseur des anneaux et ondes. */
  ringWidth: number
  /** Branches de l'étoile, lames de la croix ou rayons, selon le palier. */
  rays: number
  /** Courbe de croissance des formes. */
  ease: ImpactEase
  /** Dépassement de la courbe « Rebond » (sans effet sur les autres). */
  overshoot: number
  /**
   * Durée de la croissance : 0, un éclatement bref puis la forme se fige ;
   * 1, elle grandit jusqu'au bout de son fondu.
   */
  growthSpan: number
  /** Raideur du fondu : sous 1, il traîne ; au-dessus, il s'éteint plus vite. */
  fadeCurve: number
  /**
   * Flou de mouvement par étirement : particules et anneaux s'allongent dans
   * le sens de leur mouvement, proportionnellement à leur vitesse. 0 : aucun.
   */
  motionBlur: number
  /**
   * Degré de variation : multiplie l'écart des trois variations à la forme de
   * base. 0 : identiques ; 1 : écarts tels que réglés ; 10 : très différentes.
   */
  variance: number
  /** Trois variations, tirées au hasard à chaque frappe. */
  variants: [ImpactVariant, ImpactVariant, ImpactVariant]
}

export type ImpactTuning = Record<HitTier, ImpactTierTuning>

export const DEFAULT_IMPACT_TUNING: ImpactTuning = {
  spark: {
    color: '#3ddc84',
    core: '#eafff2',
    speed: 0.75,
    scale: 1.9,
    complexity: 1.4,
    spread: 1,
    glow: 1,
    lineLength: 2.3,
    ringSize: 1,
    ringWidth: 0.45,
    rays: 9,
    ease: 'outCubic',
    overshoot: 1.6,
    growthSpan: 0,
    fadeCurve: 0.95,
    motionBlur: 0,
    variance: 3.2,
    variants: [
      { lineLength: 1, ringSize: 1, spread: 1, raysDelta: 0, twist: 0 },
      { lineLength: 1, ringSize: 1.18, spread: 0.85, raysDelta: -1, twist: 0 },
      { lineLength: 1.15, ringSize: 0.88, spread: 1.2, raysDelta: 2, twist: 0 },
    ],
  },
  slash: {
    color: '#36f53c',
    core: '#f6ffe0',
    speed: 1.15,
    scale: 1.4,
    complexity: 1,
    spread: 1.75,
    glow: 1,
    lineLength: 1,
    ringSize: 1,
    ringWidth: 1,
    rays: 2,
    ease: 'outBack',
    overshoot: 0,
    growthSpan: 0.3,
    fadeCurve: 1,
    motionBlur: 1.1,
    variance: 2.5,
    variants: [
      { lineLength: 1, ringSize: 1, spread: 1, raysDelta: 0, twist: 0 },
      { lineLength: 1.22, ringSize: 1, spread: 0.85, raysDelta: 0, twist: 18 },
      { lineLength: 0.85, ringSize: 1, spread: 1.25, raysDelta: 1, twist: -12 },
    ],
  },
  nova: {
    color: '#ffc928',
    core: '#fffbe6',
    speed: 1,
    scale: 2.2,
    complexity: 0.75,
    spread: 2.25,
    glow: 2,
    lineLength: 0.75,
    ringSize: 0.55,
    ringWidth: 0.4,
    rays: 26,
    ease: 'outCubic',
    overshoot: 3.7,
    growthSpan: 1,
    fadeCurve: 3,
    motionBlur: 3,
    variance: 2.8,
    variants: [
      { lineLength: 1, ringSize: 1, spread: 1, raysDelta: 0, twist: 0 },
      { lineLength: 0.9, ringSize: 1.12, spread: 1.15, raysDelta: -2, twist: 0 },
      { lineLength: 1.18, ringSize: 0.92, spread: 0.85, raysDelta: 2, twist: 0 },
    ],
  },
  surge: {
    color: '#ff5e06',
    core: '#ffe6d5',
    speed: 0.85,
    scale: 2.2,
    complexity: 1.9,
    spread: 2.5,
    glow: 1.15,
    lineLength: 1,
    ringSize: 1,
    ringWidth: 1,
    rays: 19,
    ease: 'outExpo',
    overshoot: 4,
    growthSpan: 1,
    fadeCurve: 2.3,
    motionBlur: 1,
    variance: 1,
    variants: [
      { lineLength: 1, ringSize: 1, spread: 1, raysDelta: 0, twist: 0 },
      { lineLength: 1, ringSize: 1.15, spread: 1.2, raysDelta: -8, twist: 0 },
      { lineLength: 1.2, ringSize: 0.9, spread: 0.9, raysDelta: 10, twist: 0 },
    ],
  },
}

/** Bornes des réglages numériques, pour le lab et la validation de ce qui est stocké. */
export const TUNING_RANGES = {
  speed: { min: 0.25, max: 3, step: 0.05, label: 'Vitesse' },
  scale: { min: 0.4, max: 2.5, step: 0.05, label: 'Taille' },
  complexity: { min: 0, max: 2.5, step: 0.05, label: 'Complexité (particules)' },
  spread: { min: 0.2, max: 2.5, step: 0.05, label: 'Dispersion' },
  glow: { min: 0, max: 2, step: 0.05, label: 'Flash' },
  lineLength: { min: 0.2, max: 2.5, step: 0.05, label: 'Longueur des traits' },
  ringSize: { min: 0.3, max: 2, step: 0.05, label: 'Taille des anneaux' },
  ringWidth: { min: 0.3, max: 3, step: 0.05, label: 'Épaisseur des anneaux' },
  rays: { min: 1, max: 64, step: 1, label: 'Branches / rayons' },
  overshoot: { min: 0, max: 4, step: 0.05, label: 'Rebond (dépassement)' },
  growthSpan: { min: 0, max: 1, step: 0.05, label: "Croissance jusqu'au fondu" },
  fadeCurve: { min: 0.3, max: 3, step: 0.05, label: 'Raideur du fondu' },
  motionBlur: { min: 0, max: 3, step: 0.05, label: 'Flou de mouvement (étirement)' },
  variance: { min: 0, max: 10, step: 0.1, label: 'Degré de variation' },
} as const satisfies Record<string, { min: number; max: number; step: number; label: string }>

export const VARIANT_RANGES = {
  lineLength: { min: 0.5, max: 1.8, step: 0.01, label: 'Longueur des traits' },
  ringSize: { min: 0.5, max: 1.8, step: 0.01, label: 'Taille des anneaux' },
  spread: { min: 0.5, max: 1.8, step: 0.01, label: 'Dispersion' },
  raysDelta: { min: -16, max: 16, step: 1, label: 'Branches ±' },
  twist: { min: -45, max: 45, step: 1, label: 'Rotation (°)' },
} as const satisfies Record<
  keyof ImpactVariant,
  { min: number; max: number; step: number; label: string }
>

/** Bornes d'un facteur de variation amplifié (× la valeur du palier). */
const VARIANCE_FACTOR_MIN = 0.2
const VARIANCE_FACTOR_MAX = 4

/** Réglages effectifs d'une frappe : ceux du palier, modulés par la variation. */
export interface ResolvedImpactTuning extends Omit<ImpactTierTuning, 'variants'> {
  variant: number
  twist: number
}

export function resolveVariant(tier: ImpactTierTuning, index: number): ResolvedImpactTuning {
  const i = ((Math.floor(index) % 3) + 3) % 3
  const v = tier.variants[i]
  const k = tier.variance
  // Écarts multiplicatifs amplifiés en puissance (jamais négatifs), écarts
  // additifs proportionnellement ; bornés pour rester lisibles.
  const amp = (factor: number) =>
    Math.min(VARIANCE_FACTOR_MAX, Math.max(VARIANCE_FACTOR_MIN, factor ** k))
  const rays = Math.round(tier.rays + v.raysDelta * k)
  return {
    color: tier.color,
    core: tier.core,
    speed: tier.speed,
    scale: tier.scale,
    complexity: tier.complexity,
    glow: tier.glow,
    ringWidth: tier.ringWidth,
    ease: tier.ease,
    overshoot: tier.overshoot,
    growthSpan: tier.growthSpan,
    fadeCurve: tier.fadeCurve,
    motionBlur: tier.motionBlur,
    variance: k,
    lineLength: tier.lineLength * amp(v.lineLength),
    ringSize: tier.ringSize * amp(v.ringSize),
    spread: tier.spread * amp(v.spread),
    rays: Math.max(1, Math.min(TUNING_RANGES.rays.max, rays)),
    twist: (v.twist * k * Math.PI) / 180 || 0,
    variant: i,
  }
}

/**
 * Cadence d'animation des impacts (images par seconde), commune à tous les
 * paliers : 0 suit l'écran ; une valeur basse donne un rendu saccadé, façon
 * animation dessinée, et allège les machines modestes.
 */
export const DEFAULT_IMPACT_FPS = 60

export const IMPACT_FPS_CHOICES = [0, 60, 30, 24, 15, 12, 8] as const
