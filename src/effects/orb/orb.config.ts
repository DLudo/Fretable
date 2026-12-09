/**
 * Réglages de l'orbe tourbillonnante : un vortex violet, à l'essai dans le lab
 * pour remplacer le halo violet classique des notes de boss.
 *
 * L'orbe est entièrement procédurale (un petit shader WebGL) : rien à
 * télécharger, et le coût tient à la surface couverte, quelques dizaines de
 * milliers de pixels autour d'une note. Couleurs : les jetons `--boss-violet-*`.
 */
export interface VortexOrbConfig {
  /** Couleurs (expressions CSS ; les jetons violets des boss par défaut). */
  colors: {
    /** Fond du tourbillon, là où l'énergie est la plus ténue. */
    deep: string
    /** Corps des bras du tourbillon. */
    mid: string
    /** Crêtes lumineuses des bras, liseré et cœur des particules. */
    light: string
    /** Voile sombre qui creuse l'orbe et détache le violet du manche. */
    veil: string
  }
  vortex: {
    /** Rayon de l'orbe, en rayons de note (le halo classique en vaut 3,2). */
    size: number
    /** Rotation (tours par seconde ; négatif : sens des aiguilles d'une montre). */
    spin: number
    /** Torsion des bras : combien ils s'enroulent en approchant de la note. */
    twist: number
    /** Nombre de bras du tourbillon. */
    arms: number
    /** Finesse des bras (1 : larges et diffus, 6 : filaments). */
    sharpness: number
    /** Déformation tourbillonnante : le bruit qui tord bras et matière (0 : spirale nette). */
    warp: number
    /** Échelle du bruit (plus haut : volutes plus fines). */
    detail: number
    /** Vitesse à laquelle la matière se renouvelle en s'enroulant. */
    flow: number
    /** Éclat d'ensemble. */
    intensity: number
    /** Opacité du voile sombre sous le tourbillon (0 : aucun). */
    veil: number
    /** Liseré lumineux qui enserre la note. */
    rim: number
    /** Coque de l'orbe : un bord de sphère, plus lumineux en haut à gauche (0 : spirale à plat). */
    shell: number
    /** Halo diffus autour de l'orbe, sa présence à petite échelle. */
    glow: number
    /**
     * Déformation du manche : cordes et frettes happées par le tourbillon
     * (0 : aucune). Demande un instantané du fond (`backdrop`).
     */
    lens: number
    /** Cercle de sort : anneau runique qui tourne à contresens (0 : aucun). */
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
    /** Part des particules aspirées en spirale vers la note ; les autres orbitent. */
    inflow: number
    /** Inclinaison des orbites (degrés) : 0, à plat ; 80, presque de profil. */
    tilt: number
  }
  motion: {
    /** Apparition : l'orbe se déploie depuis la note (ms). */
    appearMs: number
    /** Disparition : implosion vers la note, quand celle-ci est trouvée (ms). */
    vanishMs: number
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
    size: 3.6,
    spin: 0.32,
    twist: 4.2,
    arms: 3,
    sharpness: 2.6,
    warp: 0.6,
    detail: 2.4,
    flow: 0.7,
    intensity: 1.15,
    veil: 0.5,
    rim: 0.9,
    shell: 0.45,
    glow: 0.35,
    lens: 0.7,
    sigil: 0.3,
    pulseHz: 0.8,
    pulseDepth: 0.14,
  },
  particles: {
    count: 36,
    speed: 1,
    size: 2.4,
    trail: 0.55,
    inflow: 0.6,
    tilt: 64,
  },
  motion: {
    appearMs: 420,
    vanishMs: 260,
  },
}

/**
 * Paliers de qualité (voir `perf/recommandations-performance.md`, § 3.10) :
 * densité de pixels, octaves de bruit, déformation et part des particules.
 */
export const ORB_QUALITIES = ['high', 'balanced', 'low'] as const
export type OrbQuality = (typeof ORB_QUALITIES)[number]

export interface OrbQualityTier {
  name: string
  /** Densité de pixels plafonnée du canvas. */
  dpr: number
  /** Octaves du bruit (1 à 3). */
  octaves: number
  /** Déformation par un second bruit (le plus coûteux). */
  domainWarp: boolean
  /** Part des particules gardées (0 → 1). */
  particleShare: number
  /** Échantillons par traînée. */
  trailSamples: number
}

export const ORB_QUALITY_TIERS: Record<OrbQuality, OrbQualityTier> = {
  high: {
    name: 'Haute',
    dpr: 2,
    octaves: 3,
    domainWarp: true,
    particleShare: 1,
    trailSamples: 6,
  },
  balanced: {
    name: 'Équilibrée',
    dpr: 1.5,
    octaves: 2,
    domainWarp: true,
    particleShare: 0.5,
    trailSamples: 4,
  },
  low: {
    name: 'Économie',
    dpr: 1,
    octaves: 1,
    domainWarp: false,
    particleShare: 0.2,
    trailSamples: 2,
  },
}

/** Plafond absolu de particules (taille du tampon de sommets). */
export const ORB_MAX_PARTICLES = 96
