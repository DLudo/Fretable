/**
 * Contour d'un élément prêt à être joué, quand il a le focus : il passe en
 * jaune et s'auréole d'un halo, en une transition brève (l'élément porte la
 * sienne, sur `border-color` et `box-shadow`).
 */
export const READY_GLOW =
  'focus:border-rating-star focus:shadow-[0_0_0_1px_var(--rating-star),0_0_26px_color-mix(in_oklab,var(--rating-star)_65%,transparent)]'
