import { DEFAULT_FINGERS, type Finger, type Hand } from '@/game/initiation'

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

/** Centre horizontal d'une touche, en unités. */
export const keyCenter = (cap: KeyCap) => cap.x + cap.width / 2

/** Doigt dessiné sous le clavier : sa colonne, sa longueur, et s'il joue une note. */
export interface FingerShape {
  hand: Hand
  finger: Finger
  /** Centre horizontal, en unités. */
  x: number
  /** Longueur relative (le majeur, le plus long, vaut 1). */
  length: number
  /** Touche qu'il tient, s'il en tient une. */
  key: string | null
}

const LENGTHS: Record<Finger, number> = {
  pinky: 0.62,
  ring: 0.86,
  middle: 1,
  index: 0.84,
  thumb: 0.5,
}

/**
 * Les deux mains, doigts à l'aplomb de leurs touches : ceux qui jouent une
 * note (voir `DEFAULT_FINGERS`), et les autres, en retrait, pour que la main
 * se lise.
 */
export function handShapes(): FingerShape[] {
  const at = (key: string) => keyCenter(KEYBOARD_KEYS.find((cap) => cap.key === key)!)
  const playing: FingerShape[] = Object.entries(DEFAULT_FINGERS).map(([key, { hand, finger }]) => ({
    hand,
    finger,
    key,
    x: at(key),
    length: LENGTHS[finger],
  }))
  const resting: FingerShape[] = [
    { hand: 'left', finger: 'pinky', key: null, x: at('q') - 1, length: LENGTHS.pinky },
    { hand: 'left', finger: 'thumb', key: null, x: at('d') + 0.55, length: LENGTHS.thumb },
    { hand: 'right', finger: 'thumb', key: null, x: at('j') - 0.55, length: LENGTHS.thumb },
  ]
  return [...resting, ...playing]
}
