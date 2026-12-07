import { resolveCssColor } from '../kit'
import type { ImpactPalette, Rgb } from './sprites'

/** Couleurs des paliers (expressions CSS, voir `tokens.css`). */
export const IMPACT_COLORS: Record<keyof ImpactPalette, string> = {
  spark: 'var(--hit-spark)',
  slash: 'var(--hit-slash)',
  nova: 'var(--hit-nova)',
  surge: 'var(--hit-surge)',
  hot: 'var(--reveal-highlight)',
}

export function resolvePalette(el: Element): ImpactPalette {
  const rgb = (css: string): Rgb => {
    const [r, g, b] = resolveCssColor(el, css).rgba
    return [r, g, b]
  }
  return {
    spark: rgb(IMPACT_COLORS.spark),
    slash: rgb(IMPACT_COLORS.slash),
    nova: rgb(IMPACT_COLORS.nova),
    surge: rgb(IMPACT_COLORS.surge),
    hot: rgb(IMPACT_COLORS.hot),
  }
}
