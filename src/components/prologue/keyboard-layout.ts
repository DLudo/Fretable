/**
 * Clavier AZERTY du prologue, en unités de touche (1 = une touche) : les trois
 * rangées de lettres, décalées comme sur un vrai clavier, puis la barre
 * d'espace. Les touches de modification sont omises, pour rester épuré.
 */
export interface KeyCap {
  /** Caractère produit, en minuscules (« q »). */
  key: string
  /** Libellé imprimé sur la touche. */
  label: string
  /** Coin haut-gauche et largeur, en unités. */
  x: number
  y: number
  width: number
  /** Repère tactile (F et J). */
  bump?: boolean
}

/** Espace entre deux rangées, en unités. */
const ROW_STEP = 1.14
/** Largeur occupée par une touche (le reste fait l'interstice). */
export const KEY_SIZE = 0.9

const ROWS: readonly { x: number; keys: string }[] = [
  { x: 0.5, keys: 'azertyuiop^$' },
  { x: 0.75, keys: 'qsdfghjklmù*' },
  { x: 0.25, keys: '<wxcvbn,;:!' },
]

export const KEYBOARD_KEYS: readonly KeyCap[] = [
  ...ROWS.flatMap((row, r) =>
    [...row.keys].map((key, i) => ({
      key,
      label: key.toUpperCase(),
      x: row.x + i,
      y: r * ROW_STEP,
      width: KEY_SIZE,
      ...(key === 'f' || key === 'j' ? { bump: true } : {}),
    })),
  ),
  { key: ' ', label: '', x: 3.25, y: 3 * ROW_STEP, width: 6 - (1 - KEY_SIZE) },
]

/** Encombrement du clavier, en unités. */
export const KEYBOARD_SIZE = {
  width: Math.max(...KEYBOARD_KEYS.map((k) => k.x + k.width)),
  height: 3 * ROW_STEP + KEY_SIZE,
}
