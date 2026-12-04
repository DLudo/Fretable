import { sharpOf, type PitchClass } from '@/game/music/notes'

/**
 * Touches du clavier d'ordinateur attribuées aux notes, et réglables depuis
 * l'écran des réglages.
 *
 * Une touche est reconnue d'abord au caractère qu'elle produit
 * (`KeyboardEvent.key`, minuscule) : les touches par défaut suivent ainsi la
 * disposition du clavier (q s d j k l m sur AZERTY comme sur QWERTY). Une
 * touche choisie par le joueur retient aussi son emplacement physique
 * (`KeyboardEvent.code`), qui prend le relais quand Maj change le caractère
 * produit (Maj + « , » donne « ? »).
 */
export interface KeyBinding {
  /** Caractère produit, en minuscules (« q », « ; », « arrowup »). */
  key: string
  /** Emplacement physique (« KeyA »), connu pour une touche saisie au clavier. */
  code?: string
}

export interface KeyBindings {
  /** Touche de chaque note ; une note sans touche ne se joue pas au clavier. */
  notes: Partial<Record<PitchClass, KeyBinding>>
  /** Maj + touche d'une note naturelle joue son dièse. */
  shiftSharps: boolean
}

/** Rangée de repos d'un clavier AZERTY : main gauche q s d, main droite j k l m. */
export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  notes: {
    0: { key: 'q' }, // Do
    2: { key: 's' }, // Ré
    4: { key: 'd' }, // Mi
    5: { key: 'j' }, // Fa
    7: { key: 'k' }, // Sol
    9: { key: 'l' }, // La
    11: { key: 'm' }, // Si
  },
  shiftSharps: true,
}

/** Rétrocompatibilité : correspondance par défaut des notes naturelles. */
export const NATURAL_KEYMAP: Readonly<Record<string, PitchClass>> = Object.fromEntries(
  Object.entries(DEFAULT_KEY_BINDINGS.notes).map(([pc, binding]) => [
    binding.key,
    Number(pc) as PitchClass,
  ]),
)

export type KeyResolution =
  | { kind: 'note'; pc: PitchClass; natural: PitchClass; sharp: boolean }
  /** Maj + Mi ou Maj + Si : pas de touche noire correspondante. */
  | { kind: 'no-sharp'; natural: PitchClass }

/** Frappe à résoudre : un caractère, ou un `KeyboardEvent` (caractère et emplacement). */
export type KeyInput = string | { key: string; code?: string }

const PITCH_CLASSES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const satisfies PitchClass[]

const normalize = (key: string) => key.toLowerCase()

function bindingEntries(bindings: KeyBindings): [PitchClass, KeyBinding][] {
  return PITCH_CLASSES.flatMap((pc) => {
    const binding = bindings.notes[pc]
    return binding ? [[pc, binding] as [PitchClass, KeyBinding]] : []
  })
}

/** Note attribuée à une frappe : au caractère d'abord, à l'emplacement sinon. */
export function noteOfKey(input: KeyInput, bindings: KeyBindings): PitchClass | null {
  const { key, code } = typeof input === 'string' ? { key: input, code: undefined } : input
  const entries = bindingEntries(bindings)
  const char = normalize(key)
  const byKey = entries.find(([, binding]) => binding.key === char)
  if (byKey) return byKey[0]
  if (!code) return null
  return entries.find(([, binding]) => binding.code === code)?.[0] ?? null
}

/**
 * Résout une frappe. `shift` active le mode dièse (si les réglages le
 * permettent) sur les touches des notes naturelles ; une touche attribuée
 * directement à un dièse le joue, Maj ou non.
 * Renvoie `null` pour une touche non attribuée.
 */
export function resolveKey(
  input: KeyInput,
  shift: boolean,
  bindings: KeyBindings = DEFAULT_KEY_BINDINGS,
): KeyResolution | null {
  const pc = noteOfKey(input, bindings)
  if (pc === null) return null
  if (isBlack(pc)) return { kind: 'note', pc, natural: ((pc + 11) % 12) as PitchClass, sharp: true }
  if (!shift || !bindings.shiftSharps) return { kind: 'note', pc, natural: pc, sharp: false }
  const sharp = sharpOf(pc)
  if (sharp === null) return { kind: 'no-sharp', natural: pc }
  return { kind: 'note', pc: sharp, natural: pc, sharp: true }
}

const BLACK: ReadonlySet<PitchClass> = new Set([1, 3, 6, 8, 10])
/** Touche noire du piano (dièse). */
export const isBlack = (pc: PitchClass) => BLACK.has(pc)

const NAMED_KEYS: Readonly<Record<string, string>> = {
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  backspace: '⌫',
}

/** Libellé court d'une touche (« Q », « ; », « ↑ », « F5 »). */
export function keyLabel(key: string): string {
  const named = NAMED_KEYS[key]
  return named ?? key.toUpperCase()
}

/**
 * Touche acceptée par la saisie des réglages : un caractère imprimable (hors
 * espace), une flèche, une touche de fonction ou Retour arrière. Les touches
 * qui servent ailleurs (Entrée, Espace, Échap, Tab, modificateurs) sont refusées.
 */
export function bindableKey(key: string): boolean {
  if (key === ' ' || key === 'Dead' || key === 'Unidentified') return false
  if ([...key].length === 1) return true
  const k = normalize(key)
  return k in NAMED_KEYS || /^f([1-9]|1[0-2])$/.test(k)
}

/** Raccourci à afficher sur une touche du piano (« Q », « ⇧Q »), ou `null`. */
export function keyHint(
  pc: PitchClass,
  bindings: KeyBindings = DEFAULT_KEY_BINDINGS,
): string | null {
  const direct = bindings.notes[pc]
  if (direct) return keyLabel(direct.key)
  if (!bindings.shiftSharps || !isBlack(pc)) return null
  const natural = bindings.notes[((pc + 11) % 12) as PitchClass]
  return natural ? `⇧${keyLabel(natural.key)}` : null
}

const sameKey = (a: KeyBinding, b: KeyBinding) =>
  a.key === b.key || (a.code !== undefined && a.code === b.code)

/** Paires de notes qui partagent une touche (réglages abîmés, saisie en cours). */
export function findConflicts(bindings: KeyBindings): [PitchClass, PitchClass][] {
  const entries = bindingEntries(bindings)
  const conflicts: [PitchClass, PitchClass][] = []
  entries.forEach(([pc, binding], i) => {
    for (const [other, otherBinding] of entries.slice(i + 1))
      if (sameKey(binding, otherBinding)) conflicts.push([pc, other])
  })
  return conflicts
}

export interface Assignment {
  bindings: KeyBindings
  /** Note qui tenait déjà cette touche : elle reçoit l'ancienne touche de `pc` (ou plus aucune). */
  swapped: { pc: PitchClass; binding: KeyBinding | null } | null
}

/**
 * Attribue une touche à une note. Si une autre note la tenait déjà, les deux
 * échangent leurs touches : aucune touche ne joue jamais deux notes.
 */
export function assignKey(bindings: KeyBindings, pc: PitchClass, binding: KeyBinding): Assignment {
  const next: KeyBinding = { ...binding, key: normalize(binding.key) }
  const previous = bindings.notes[pc] ?? null
  const holder = bindingEntries(bindings).find(
    ([other, held]) => other !== pc && sameKey(held, next),
  )
  const notes = { ...bindings.notes, [pc]: next }
  if (!holder) return { bindings: { ...bindings, notes }, swapped: null }
  const [other] = holder
  if (previous) notes[other] = previous
  else delete notes[other]
  return { bindings: { ...bindings, notes }, swapped: { pc: other, binding: previous } }
}

/** Retire la touche d'une note. */
export function unbindKey(bindings: KeyBindings, pc: PitchClass): KeyBindings {
  const notes = { ...bindings.notes }
  delete notes[pc]
  return { ...bindings, notes }
}

/** Relit des réglages stockés ; ce qui est illisible ou en conflit rend les touches par défaut. */
export function parseKeyBindings(raw: string | null): KeyBindings {
  if (!raw) return DEFAULT_KEY_BINDINGS
  try {
    const data = JSON.parse(raw) as { notes?: unknown; shiftSharps?: unknown }
    if (typeof data !== 'object' || data === null || typeof data.notes !== 'object' || !data.notes)
      return DEFAULT_KEY_BINDINGS
    const notes: KeyBindings['notes'] = {}
    for (const pc of PITCH_CLASSES) {
      const value = (data.notes as Record<string, unknown>)[pc]
      if (typeof value !== 'object' || value === null) continue
      const { key, code } = value as { key?: unknown; code?: unknown }
      if (typeof key !== 'string' || !key || !bindableKey(key)) continue
      notes[pc] =
        typeof code === 'string' && code ? { key: normalize(key), code } : { key: normalize(key) }
    }
    const bindings: KeyBindings = {
      notes,
      shiftSharps: typeof data.shiftSharps === 'boolean' ? data.shiftSharps : true,
    }
    return findConflicts(bindings).length ? DEFAULT_KEY_BINDINGS : bindings
  } catch {
    return DEFAULT_KEY_BINDINGS
  }
}

/** Les réglages sont-ils ceux d'origine ? */
export function isDefaultBindings(bindings: KeyBindings): boolean {
  return (
    JSON.stringify(parseKeyBindings(JSON.stringify(bindings))) ===
    JSON.stringify(DEFAULT_KEY_BINDINGS)
  )
}
