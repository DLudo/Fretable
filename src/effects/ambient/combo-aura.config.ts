/**
 * Réglages de l'aura de combo : halo bleu et particules autour du manche.
 *
 * L'aura est procédurale (canvas) : elle suit le contour réel du manche, et ne
 * pèse rien à télécharger. Tout son
 * rendu se règle ici. Pour une texture faite dans After Effects, exportez une
 * image (PNG ou WebP, fond transparent) dans `public/fx/combo/` et indiquez son
 * chemin dans `particles.sprite`.
 */
export interface ComboAuraConfig {
  /** Couleurs (expressions CSS ; les jetons du thème par défaut). */
  colors: {
    /** Halo diffus. */
    glow: string
    /** Liseré net sur le bord du manche. */
    rim: string
    /** Particules. */
    particle: string
    /** Étincelles claires, mêlées aux particules. */
    spark: string
    /** Teinte refroidie : les braises y virent avant de s'éteindre (voir `particles.cooling`). */
    cool: string
  }
  glow: {
    /** Épaisseur du liseré (px). */
    rimWidthPx: number
    /** Portée du halo (px). */
    blurPx: number
    /** Couches de halo superposées : plus il y en a, plus il est dense. */
    passes: number
    /** Respiration du halo : fréquence (Hz) et amplitude (0 → 1). */
    pulseHz: number
    pulseDepth: number
    /** Apparition et extinction (ms). */
    fadeInMs: number
    fadeOutMs: number
    /** Éclat au déclenchement : surintensité initiale (0 = aucune) et sa décroissance (ms). */
    introBoost: number
    introDecayMs: number
    /** Fondu vers l'extrémité coupée du manche, après la 12ᵉ frette (mm). */
    endFadeMm: number
  }
  particles: {
    /** Particules émises par seconde pendant le combo. */
    ratePerSecond: number
    /** Plafond de particules vivantes. */
    max: number
    /** Gerbe émise d'un coup au déclenchement. */
    burst: number
    /** Durée de vie (ms), vitesse de départ (px/s) et rayon (px) : bornes [min, max]. */
    lifeMs: [number, number]
    speedPxPerSecond: [number, number]
    radiusPx: [number, number]
    /** Part du mouvement le long du bord (0 : départ perpendiculaire au manche). */
    drift: number
    /** Freinage par seconde (0 : aucun, 1 : arrêt en une seconde). */
    drag: number
    /** Proportion d'étincelles claires. */
    sparkRatio: number
    /**
     * Poussée vers le haut de l'écran (px/s²), 0 : aucune. Les flammes montent :
     * pleine sur le bord du haut, à moitié sur les côtés, nulle sur le bord du bas.
     */
    lift: number
    /**
     * Turbulence (px/s²) : un souffle irrégulier dévie chaque braise, qui monte
     * en vacillant au lieu de filer droit. 0 : trajectoire régulière.
     */
    turbulence: number
    /** Scintillement (0 → 1) : l'éclat de chaque braise palpite vite, comme un feu. */
    flicker: number
    /**
     * Refroidissement (0 → 1) : la braise passe du blanc chaud (étincelle) à sa
     * couleur, puis à la teinte refroidie avant de s'éteindre. 0 : couleur fixe.
     */
    cooling: number
    /** Étirement des étincelles dans le sens de leur course, selon leur vitesse (0 : points ronds). */
    streak: number
    /**
     * Braises floues au premier plan, comme hors de la profondeur de champ :
     * leur part (0 → 1), leur taille (× rayon) et leur opacité.
     */
    bokehRatio: number
    bokehSize: number
    bokehOpacity: number
    /** Texture des particules (`/fx/combo/particule.png`), sinon un point lumineux généré. */
    sprite: string | null
  }
  /**
   * Marge autour du manche où halo et particules peuvent déborder (px) ; les
   * particules s'effacent en l'approchant.
   */
  bleedPx: number
}

export const COMBO_AURA: ComboAuraConfig = {
  colors: {
    glow: 'var(--combo-glow)',
    rim: 'var(--combo-spark)',
    particle: 'var(--combo)',
    spark: 'var(--combo-spark)',
    cool: 'oklch(0.42 0.14 262)',
  },
  glow: {
    rimWidthPx: 2.7,
    blurPx: 46,
    passes: 2,
    pulseHz: 1.35,
    pulseDepth: 0.51,
    fadeInMs: 140,
    fadeOutMs: 420,
    introBoost: 1.45,
    introDecayMs: 1500,
    endFadeMm: 60,
  },
  particles: {
    ratePerSecond: 81,
    max: 79,
    burst: 226,
    lifeMs: [550, 1300],
    speedPxPerSecond: [229, 229],
    radiusPx: [1.2, 7.5],
    drift: 0.45,
    drag: 2.9,
    sparkRatio: 0.55,
    lift: 0,
    turbulence: 170,
    flicker: 0,
    cooling: 0.6,
    streak: 0.75,
    bokehRatio: 0.12,
    bokehSize: 3.2,
    bokehOpacity: 0.35,
    sprite: null,
  },
  bleedPx: 40,
}

/**
 * Aura du combo enflammé (boss final, dès 10 réussites d'affilée) : halo orangé
 * qui vacille plus vite, et des particules plus nombreuses qui montent comme
 * des flammes. Passer de `COMBO_AURA` à celle-ci, combo allumé, ravive l'aura.
 */
export const COMBO_FIRE_AURA: ComboAuraConfig = {
  colors: {
    glow: 'var(--combo-fire-glow)',
    rim: 'var(--combo-fire-spark)',
    particle: 'var(--combo-fire)',
    spark: 'var(--combo-fire-spark)',
    cool: 'oklch(0.4 0.15 28)',
  },
  glow: {
    rimWidthPx: 1.9,
    blurPx: 29,
    passes: 8,
    pulseHz: 2.6,
    pulseDepth: 0.25,
    fadeInMs: 230,
    fadeOutMs: 420,
    introBoost: 4,
    introDecayMs: 250,
    endFadeMm: 54,
  },
  particles: {
    ratePerSecond: 288,
    max: 600,
    burst: 154,
    lifeMs: [450, 1100],
    speedPxPerSecond: [130, 300],
    radiusPx: [0.7, 3.9],
    drift: 0.76,
    drag: 3.15,
    sparkRatio: 0.35,
    lift: 355,
    turbulence: 495,
    flicker: 0.5,
    cooling: 1,
    streak: 1.1,
    bokehRatio: 0.18,
    bokehSize: 2.9,
    bokehOpacity: 0.4,
    sprite: null,
  },
  // Plus de marge : les braises montent jusqu'à une centaine de px au-dessus du manche.
  bleedPx: 180,
}
