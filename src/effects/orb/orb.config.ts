/**
 * Réglages de l'orbe tourbillonnante : le sort violet qui nimbe les notes
 * violettes en jeu (case fragile de Nightmares Bearer), à la place de l'ancien
 * halo. Ils se retouchent dans le lab (onglet « Orbe »), qui les copie au format
 * de ce fichier.
 *
 * L'orbe est entièrement procédurale (un petit shader WebGL) : une fumée en
 * volume, traversée par quelques pas de rayon, tordue par un tourbillon et un
 * champ de déplacement, éclairée de l'intérieur par la note. Rien à
 * télécharger ; le coût tient à la surface couverte, quelques dizaines de
 * milliers de pixels autour d'une note. Couleurs : les jetons `--boss-violet-*`.
 */
export interface VortexOrbConfig {
  /** Couleurs (expressions CSS ; les jetons violets des boss par défaut). */
  colors: {
    /** Corps de la fumée, loin de la lumière. */
    deep: string
    /** Fumée éclairée par la note. */
    mid: string
    /** Cœur incandescent, filaments, liseré et cœur des particules. */
    light: string
    /** Fumée dans l'ombre : ce qui assombrit le manche derrière l'orbe. */
    veil: string
  }
  vortex: {
    /** Rayon de l'orbe, en rayons de note (le halo classique en vaut 3,2). */
    size: number
    /** Rotation d'ensemble (tours par seconde ; négatif : sens inverse). */
    spin: number
    /** Torsion : combien la fumée s'enroule en approchant de la note. */
    twist: number
    /** Cisaillement : des couches qui tournent à des vitesses différentes, et se ressaisissent. */
    shear: number
    /** Déplacement : un champ de bruit qui tord toute l'orbe (0 : tourbillon net). */
    turbulence: number
    /** Échelle de la fumée (plus haut : volutes plus fines). */
    detail: number
    /** Bouillonnement : vitesse à laquelle la fumée se renouvelle. */
    flow: number
    /** Silhouette déchiquetée : vrilles qui s'échappent et se rétractent (0 : boule nette). */
    ragged: number
    /** Densité de la fumée. */
    density: number
    /** Opacité de la fumée dans l'ombre (0 : seule la lumière se voit). */
    veil: number
    /** Filaments lumineux sur les crêtes de la fumée. */
    wisps: number
    /** Lumière de la note qui éclaire la fumée de l'intérieur. */
    core: number
    /** Inclinaison de l'axe du tourbillon vers le joueur (degrés) : le volume. */
    tilt: number
    /** Éclat d'ensemble. */
    intensity: number
    /** Liseré lumineux qui enserre la note. */
    rim: number
    /** Halo diffus autour de l'orbe, sa présence à petite échelle. */
    glow: number
    /**
     * Déformation du manche : cordes et frettes happées par le tourbillon
     * (0 : aucune). Demande un instantané du fond (`backdrop`).
     */
    lens: number
    /** Cercle de sort : anneau runique brisé qui tourne à contresens (0 : aucun). */
    sigil: number
    /** Respiration : fréquence (Hz) et amplitude (0 → 1). */
    pulseHz: number
    pulseDepth: number
  }
  particles: {
    /** Particules en vol (plafonnées selon la qualité). */
    count: number
    /** Vitesse de leur course. */
    speed: number
    /** Taille (px à l'échelle du bureau). */
    size: number
    /** Longueur des traînées (0 : points seuls). */
    trail: number
    /** Part des particules aspirées en spirale vers la note. */
    inflow: number
    /** Part des particules crachées par la note, qui s'échappent en vrille. */
    ejecta: number
    /** Désordre des trajectoires : écarts, à-coups, changements d'allure. */
    chaos: number
  }
  motion: {
    /** Apparition : l'orbe se déploie depuis la note (ms). */
    appearMs: number
  }
  /**
   * Explosion, quand la note est trouvée : l'orbe se contracte un instant, puis
   * se déchire dans un éclair. La fumée est soufflée en une coque qui se dissipe,
   * une onde de choc file sur le manche, les traînées sont projetées au loin
   * avec une gerbe d'étincelles, et les cordes happées reviennent en vibrant.
   */
  burst: {
    /** Contraction avant le souffle (ms) : l'élan du sort. */
    anticipationMs: number
    /** Durée de l'explosion (ms). */
    durationMs: number
    /** Portée du souffle : rayon final de la fumée, en rayons d'orbe. */
    reach: number
    /** Éclair au cœur, et chaleur de la fumée qui s'en refroidit. */
    flash: number
    /** Onde de choc : anneau lumineux et cordes déviées à son passage. */
    shock: number
    /** Force de projection des traînées et des étincelles. */
    debris: number
    /** Étincelles ajoutées au moment du souffle (plafonnées selon la qualité). */
    sparks: number
    /** Rayons de lumière qui jaillissent de la note. */
    rays: number
    /** Retour des cordes happées : elles vibrent en se relâchant (0 : retour sec). */
    recoil: number
  }
}

export const VORTEX_ORB: VortexOrbConfig = {
  colors: {
    deep: 'var(--boss-violet-glow)',
    mid: 'var(--boss-violet-vivid)',
    light: 'var(--boss-violet-faint)',
    veil: 'var(--boss-violet-ink)',
  },
  vortex: {
    size: 3.1,
    spin: -0.29,
    twist: 3.6,
    shear: 1.33,
    turbulence: 1.47,
    detail: 1.9,
    flow: 0.81,
    ragged: 0.93,
    density: 1,
    veil: 0.75,
    wisps: 0.23,
    core: 3,
    tilt: 28,
    intensity: 1.25,
    rim: 0.55,
    glow: 0.56,
    lens: 0.45,
    sigil: 0,
    pulseHz: 0.8,
    pulseDepth: 0.29,
  },
  particles: {
    count: 13,
    speed: 1.49,
    size: 6,
    trail: 0.43,
    inflow: 1,
    ejecta: 0.26,
    chaos: 0.17,
  },
  motion: {
    appearMs: 160,
  },
  burst: {
    anticipationMs: 90,
    durationMs: 900,
    reach: 2.3,
    flash: 1,
    shock: 1,
    debris: 1,
    sparks: 32,
    rays: 0.45,
    recoil: 1,
  },
}

/**
 * Paliers de qualité (voir `perf/recommandations-performance.md`, § 3.10) :
 * densité de pixels, pas de rayon dans la fumée, octaves de bruit et part des
 * particules.
 */
export const ORB_QUALITIES = ['high', 'balanced', 'low'] as const
export type OrbQuality = (typeof ORB_QUALITIES)[number]

export interface OrbQualityTier {
  name: string
  /** Densité de pixels plafonnée du canvas. */
  dpr: number
  /** Pas de rayon à travers la fumée : sa profondeur. */
  steps: number
  /** Octaves du bruit de la fumée (1 à 4). */
  octaves: number
  /** Octaves du champ de déplacement (1 à 3). */
  warpOctaves: number
  /** Ombre propre de la fumée (un second échantillon par pas) : son relief. */
  lightTap: boolean
  /** Part des particules gardées (0 → 1). */
  particleShare: number
  /** Échantillons par traînée. */
  trailSamples: number
}

export const ORB_QUALITY_TIERS: Record<OrbQuality, OrbQualityTier> = {
  high: {
    name: 'Haute',
    dpr: 2,
    steps: 10,
    octaves: 3,
    warpOctaves: 3,
    lightTap: true,
    particleShare: 1,
    trailSamples: 10,
  },
  balanced: {
    name: 'Équilibrée',
    dpr: 1.5,
    steps: 7,
    octaves: 2,
    warpOctaves: 2,
    lightTap: true,
    particleShare: 0.55,
    trailSamples: 6,
  },
  low: {
    name: 'Économie',
    dpr: 1,
    steps: 4,
    octaves: 2,
    warpOctaves: 1,
    lightTap: false,
    particleShare: 0.25,
    trailSamples: 3,
  },
}

/** Plafond absolu de particules, étincelles de l'explosion comprises (taille du tampon de sommets). */
export const ORB_MAX_PARTICLES = 160

/** Plafond des particules en vol avant l'explosion. */
export const ORB_MAX_FLYING = 96

/**
 * Demi-côté de la surface (en rayons d'orbe) que l'explosion peut couvrir :
 * fumée soufflée, onde de choc et étincelles, avec la marge de leur fondu.
 */
export function orbBurstExtent(burst: VortexOrbConfig['burst']): number {
  return Math.max(1.25, burst.reach * 1.25 + 0.35)
}
