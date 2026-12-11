import swampUrl from '@/assets/backdrops/marais.webp'

/**
 * Décor des parties : un marais brumeux, arbres morts et pierres tombales,
 * à 40 % d'opacité, en `cover` derrière tous les éléments de l'écran de jeu
 * (parties classiques, gardiens, boss). La classe pose l'image sur la racine
 * de l'écran (règle `.game-backdrop` de `index.css`) : ni élément, ni calque,
 * ni `z-index` de plus. L'accueil, le monde et les écrans secondaires restent
 * sur leur aplat.
 *
 * L'image (WebP 1200 × 675, ≈ 44 Ko) est statique : peinte une fois, elle ne
 * coûte ensuite que lorsque le navigateur repeint une zone de l'écran.
 */
export const GAME_BACKDROP_CLASS = 'game-backdrop'

/** Image chargée d'avance, gardée en mémoire pour que le navigateur ne l'évince pas. */
let warmed: HTMLImageElement | null = null

/**
 * Charge et décode le décor en tâche de fond, le navigateur au repos : la
 * première partie s'ouvre ainsi sur son marais, sans apparition tardive ni
 * décodage au moment de la première image.
 */
export function preloadGameBackdrop(): void {
  if (warmed || typeof window === 'undefined') return
  const load = () => {
    if (warmed) return
    const image = new Image()
    image.decoding = 'async'
    image.src = swampUrl
    // Décodage hors du fil principal ; un échec (réseau, format) n'a pas de suite :
    // la règle CSS retentera le chargement à l'ouverture de la partie.
    image.decode?.().catch(() => {})
    warmed = image
  }
  if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 3000 })
  else globalThis.setTimeout(load, 1500)
}
