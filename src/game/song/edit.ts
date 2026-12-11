import { BOSS_RULES } from '@/game/config'
import { blockedByHold } from '@/game/boss/chart'
import type { Random } from '@/game/engine/challenge'
import type { ConsumableId } from '@/game/items/catalog'
import { isSharp, noteName, type PitchClass } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING, stringNumber, type Tuning } from '@/game/music/tuning'
import { backingRange, chordAt, chordPool, keyAt } from './harmony'
import {
  barTicks,
  BOSS_HITS,
  regularCount,
  SONG_PPQ,
  songLoop,
  sortedNotes,
  ticksToMs,
  type BossSong,
  type SongNote,
} from './song'

/*
 * Gestes de l'éditeur sur un morceau, purs : chacun rend un nouveau morceau
 * (l'historique d'annulation n'a qu'à garder les précédents).
 */

/** Cases jouables d'un morceau : cases 1 à 12, comme le terrain du boss. */
export const SONG_FRETS = { min: 1, max: 12 } as const

export interface Position {
  stringIndex: number
  fret: number
}

export interface PlacementRules {
  tuning?: Tuning
  /** Écart visé (en cases) avec la note précédente. */
  reachFrets?: number
  /** Jamais la case de la note précédente (derniers paliers). */
  distinctFret?: boolean
}

export const nextNoteId = (song: Pick<BossSong, 'notes'>): number =>
  song.notes.reduce((max, note) => Math.max(max, note.id), 0) + 1

export const noteAtTick = (song: Pick<BossSong, 'notes'>, tick: number): SongNote | null =>
  song.notes.find((note) => note.tick === tick) ?? null

/** Dernière note posée avant `tick` (exclu). */
export const noteBefore = (song: Pick<BossSong, 'notes'>, tick: number): SongNote | null =>
  sortedNotes(song.notes)
    .filter((note) => note.tick < tick)
    .at(-1) ?? null

/** Première note posée après `tick` (exclu). */
export const noteAfter = (song: Pick<BossSong, 'notes'>, tick: number): SongNote | null =>
  sortedNotes(song.notes).find((note) => note.tick > tick) ?? null

/** Toutes les cases d'une note, cases 1 à 12, rangées de la plus grave à la plus aiguë sur le manche. */
export function positionsOf(pc: PitchClass, tuning: Tuning = STANDARD_TUNING): Position[] {
  const all: Position[] = []
  for (let fret = SONG_FRETS.min; fret <= SONG_FRETS.max; fret++) {
    for (let stringIndex = 0; stringIndex < tuning.strings.length; stringIndex++) {
      if (pitchClassAt(tuning, stringIndex, fret) === pc) all.push({ stringIndex, fret })
    }
  }
  return all
}

/**
 * Case d'une note frappée au clavier : la plus proche de la note qui la
 * précède (à `reachFrets` cases au plus si possible, puis sur la corde la plus
 * voisine), comme le fait le générateur de partitions. Sans note avant elle,
 * vers la case 5, au milieu du manche.
 */
export function placeNote(
  pc: PitchClass,
  previous: Position | null,
  { tuning = STANDARD_TUNING, distinctFret = false }: PlacementRules = {},
): Position {
  const candidates = positionsOf(pc, tuning)
  const pool =
    distinctFret && previous
      ? candidates.filter((c) => c.fret !== previous.fret).length > 0
        ? candidates.filter((c) => c.fret !== previous.fret)
        : candidates
      : candidates
  const anchor = previous ?? { stringIndex: (tuning.strings.length - 1) / 2, fret: 5 }
  const cost = (c: Position) =>
    Math.abs(c.fret - anchor.fret) * 10 + Math.abs(c.stringIndex - anchor.stringIndex)
  return pool.reduce((best, c) => (cost(c) < cost(best) ? c : best))
}

/** Case suivante (`step` = 1) ou précédente (−1) de la même note, le long du manche. */
export function cyclePosition(
  current: Position,
  step: 1 | -1,
  tuning: Tuning = STANDARD_TUNING,
): Position {
  const pc = pitchClassAt(tuning, current.stringIndex, current.fret)
  const all = positionsOf(pc, tuning)
  const index = all.findIndex(
    (p) => p.stringIndex === current.stringIndex && p.fret === current.fret,
  )
  return all[(index + step + all.length) % all.length] ?? current
}

/** Pose (ou remplace) la note de la ligne `tick`. */
export function writeNote(
  song: BossSong,
  note: Omit<SongNote, 'id'>,
): { song: BossSong; note: SongNote } {
  const written: SongNote = { id: nextNoteId(song), ...note }
  if (!written.holdTicks) delete written.holdTicks
  if (!written.bonus) delete written.bonus
  if (!written.loot || written.bonus) delete written.loot
  const notes = sortedNotes([...song.notes.filter((n) => n.tick !== note.tick), written])
  return { song: { ...song, notes }, note: written }
}

/** Retire la note de la ligne `tick` (sans effet s'il n'y en a pas). */
export function removeNoteAt(song: BossSong, tick: number): BossSong {
  return song.notes.some((note) => note.tick === tick)
    ? { ...song, notes: song.notes.filter((note) => note.tick !== tick) }
    : song
}

/** Change une note ; une note bonus ne porte ni butin ni maintien. */
export function updateNote(
  song: BossSong,
  id: number,
  patch: Partial<Omit<SongNote, 'id'>>,
): BossSong {
  let changed = false
  const notes = song.notes.map((note) => {
    if (note.id !== id) return note
    changed = true
    const next: SongNote = { ...note, ...patch }
    if (!next.holdTicks || next.holdTicks <= 0) delete next.holdTicks
    if (!next.bonus) delete next.bonus
    if (!next.loot) delete next.loot
    if (next.bonus) {
      delete next.loot
      delete next.holdTicks
    }
    return next
  })
  return changed ? { ...song, notes: sortedNotes(notes) } : song
}

/** Attribue (ou retire, `null`) un consommable à une note du boss. */
export const setNoteLoot = (song: BossSong, id: number, loot: ConsumableId | null): BossSong =>
  updateNote(song, id, { loot: loot ?? undefined })

/**
 * Maintien d'une note, de son instant jusqu'à `endTick` : nul (note simple)
 * si `endTick` ne la dépasse pas. Une note bonus ne se tient pas.
 */
export function holdUntil(song: BossSong, id: number, endTick: number): BossSong {
  const note = song.notes.find((n) => n.id === id)
  if (!note || note.bonus) return song
  const holdTicks = Math.max(0, endTick - note.tick)
  if ((note.holdTicks ?? 0) === holdTicks) return song
  return updateNote(song, id, { holdTicks })
}

/* ------------------------------------------------------------------------ */
/* Sélection : gestes sur plusieurs notes.                                  */
/* ------------------------------------------------------------------------ */

/** Retire les notes `ids`. */
export function removeNotes(song: BossSong, ids: ReadonlySet<number>): BossSong {
  if (!song.notes.some((note) => ids.has(note.id))) return song
  return { ...song, notes: song.notes.filter((note) => !ids.has(note.id)) }
}

/** Rend bonus (ou ordinaires) les notes `ids` ; une note bonus perd butin et maintien. */
export function setNotesBonus(song: BossSong, ids: ReadonlySet<number>, bonus: boolean): BossSong {
  let next = song
  for (const id of ids) next = updateNote(next, id, { bonus: bonus || undefined })
  return next
}

/** Notes copiées : leur instant compté depuis la première, sans identifiant. */
export type NoteClip = Omit<SongNote, 'id'>[]

export function copyNotes(song: BossSong, ids: ReadonlySet<number>): NoteClip {
  const picked = sortedNotes(song.notes.filter((note) => ids.has(note.id)))
  const origin = picked[0]?.tick ?? 0
  return picked.map(({ id: _id, ...note }) => ({ ...note, tick: note.tick - origin }))
}

/**
 * Colle des notes à partir de `tick` (lignes déjà écrites remplacées, rien
 * avant le début du morceau) ; rend les identifiants des notes posées, pour
 * les sélectionner.
 */
export function pasteNotes(
  song: BossSong,
  clip: NoteClip,
  tick: number,
): { song: BossSong; ids: Set<number> } {
  let next = song
  const ids = new Set<number>()
  for (const note of clip) {
    if (tick + note.tick < 0) continue
    const written = writeNote(next, { ...note, tick: tick + note.tick })
    next = written.song
    ids.add(written.note.id)
  }
  return { song: next, ids }
}

/**
 * Décale les notes `ids` de `delta` ticks, d'un bloc : refusé (morceau rendu
 * tel quel) si l'une passerait avant le début ou sur une ligne écrite hors
 * de la sélection.
 */
export function moveNotes(song: BossSong, ids: ReadonlySet<number>, delta: number): BossSong {
  if (delta === 0) return song
  const moving = song.notes.filter((note) => ids.has(note.id))
  if (moving.length === 0) return song
  const fixed = new Set(song.notes.filter((note) => !ids.has(note.id)).map((note) => note.tick))
  if (moving.some((note) => note.tick + delta < 0 || fixed.has(note.tick + delta))) return song
  const notes = song.notes.map((note) =>
    ids.has(note.id) ? { ...note, tick: note.tick + delta } : note,
  )
  return { ...song, notes: sortedNotes(notes) }
}

/* ------------------------------------------------------------------------ */
/* Mode « auto ».                                                           */
/* ------------------------------------------------------------------------ */

/**
 * Niveaux du mode « auto », du plus lent au plus dense : une valeur de base
 * (en noires) et la part de ses valeurs qui se divisent en deux.
 */
export interface AutoLevel {
  level: number
  /** Valeur de base, en noires : 4 la ronde, 2 la blanche, 1 la noire. */
  base: number
  /** Probabilité qu'une valeur de base se divise en deux. */
  split: number
  description: string
}

export const AUTO_LEVELS: readonly AutoLevel[] = [
  { level: 1, base: 4, split: 0.25, description: 'Rondes, quelques blanches' },
  { level: 2, base: 4, split: 0.5, description: 'Rondes, davantage de blanches' },
  { level: 3, base: 2, split: 0.25, description: 'Blanches, quelques noires' },
  { level: 4, base: 2, split: 0.5, description: 'Blanches, davantage de noires' },
  { level: 5, base: 1, split: 0.25, description: 'Noires, quelques croches' },
  { level: 6, base: 1, split: 0.5, description: 'Noires, davantage de croches' },
]

/**
 * Rythme d'un niveau sur `[start, end)` : chaque mesure se découpe en valeurs
 * de base depuis son premier temps (la dernière raccourcie si la mesure ne
 * les contient pas toutes, en 3/4 par exemple), et la part `split` d'entre
 * elles, tirées au hasard, se divise en deux. La part est tenue exactement
 * (arrondie), pour que chaque niveau soit plus dense que le précédent.
 * Rend les instants des notes.
 */
export function autoRhythm(
  song: BossSong,
  { start, end }: { start: number; end: number },
  { base, split }: Pick<AutoLevel, 'base' | 'split'>,
  random: Random = Math.random,
): number[] {
  const bar = barTicks(song)
  const unit = base * SONG_PPQ
  const half = unit / 2
  const units: { at: number; halves: boolean }[] = []
  for (let barStart = Math.floor(start / bar) * bar; barStart < end; barStart += bar) {
    for (let at = barStart; at < barStart + bar; at += unit) {
      const length = Math.min(unit, barStart + bar - at)
      const halves = half < length && at + half >= start && at + half < end
      if ((at >= start && at < end) || halves) units.push({ at, halves })
    }
  }
  // Tirage sans remise des valeurs à diviser, parmi celles qui le peuvent.
  const divisible = units.filter((u) => u.halves)
  const quota = Math.round(split * divisible.length)
  for (let i = 0; i < quota; i++) {
    const j = i + Math.min(divisible.length - i - 1, Math.floor(random() * (divisible.length - i)))
    ;[divisible[i], divisible[j]] = [divisible[j], divisible[i]]
  }
  const divided = new Set(divisible.slice(0, quota))
  return units
    .flatMap((u) => (divided.has(u) ? [u.at, u.at + half] : [u.at]))
    .filter((tick) => tick >= start && tick < end)
}

/**
 * Mode « auto » : écrit une partie sur la partie jouable du MIDI (sa boucle,
 * sinon tout le fichier), au rythme du niveau choisi, en remplaçant les notes
 * qui s'y trouvaient. Chaque note est un ton de l'accord qui sonne à cet
 * instant, la gamme de la section donnant la tierce des power chords ; elle
 * diffère de la précédente et tombe à `reachFrets` cases d'elle si possible,
 * sur une autre case, comme dans les partitions tirées au hasard ; un premier
 * temps de mesure joue la fondamentale. C'est une ébauche, à retoucher à la
 * main (et `Ctrl Z` rend la partie d'avant).
 */
export function autoFill(
  song: BossSong,
  level: Pick<AutoLevel, 'base' | 'split'>,
  { random = Math.random, ...rules }: PlacementRules & { random?: Random } = {},
): { song: BossSong; added: number; removed: number } {
  const backing = song.backing
  const range = backing ? backingRange(backing) : null
  if (!backing || !range) return { song, added: 0, removed: 0 }
  const tuning = rules.tuning ?? STANDARD_TUNING
  const reach = rules.reachFrets ?? BOSS_RULES.reachFrets
  const bar = barTicks(song)
  const inside = (tick: number) => tick >= range.start && tick < range.end
  const removed = song.notes.filter((note) => inside(note.tick)).length
  let next: BossSong = { ...song, notes: song.notes.filter((note) => !inside(note.tick)) }
  // Une note tenue d'avant la boucle qui y déborde garde sa fin libre.
  const heldUntil = Math.max(
    -1,
    ...next.notes.filter((n) => n.tick < range.start).map((n) => n.tick + (n.holdTicks ?? 0)),
  )
  let added = 0
  for (const tick of autoRhythm(next, range, level, random)) {
    if (tick <= heldUntil) continue
    const chord = chordAt(backing.chords, tick)
    if (!chord) continue
    const pool = chordPool(chord, keyAt(backing.keys, tick))
    // La note d'avant ; à défaut, celle d'après, pour rester groupé autour d'elle.
    const previous = noteBefore(next, tick) ?? noteAfter(next, tick)
    const previousPc = previous ? pitchClassAt(tuning, previous.stringIndex, previous.fret) : null
    const fresh = pool.filter((pc) => pc !== previousPc)
    const tones = fresh.length > 0 ? fresh : pool
    // Toutes les cases de ces notes à portée de la précédente, sur une autre
    // case qu'elle si possible (deux notes d'affilée dans un même couloir se
    // lisent mal) ; sans note voisine, au plus près du milieu du manche.
    const all = tones.flatMap((pc) =>
      previous ? positionsOf(pc, tuning).map((position) => ({ pc, position })) : [],
    )
    const inReach = all.filter((o) => Math.abs(o.position.fret - previous!.fret) <= reach)
    const apart = inReach.filter((o) => o.position.fret !== previous!.fret)
    const options =
      apart.length > 0
        ? apart
        : inReach.length > 0
          ? inReach
          : tones.map((pc) => ({ pc, position: placeNote(pc, previous, rules) }))
    // Premier temps de la mesure : la fondamentale, si elle est à portée.
    const roots = tick % bar === 0 ? options.filter((o) => o.pc === chord.root) : []
    const choices = roots.length > 0 ? roots : options
    const choice = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))]
    next = writeNote(next, { tick, ...choice.position }).song
    added++
  }
  return { song: next, added, removed }
}

/* ------------------------------------------------------------------------ */
/* Vérifications.                                                           */
/* ------------------------------------------------------------------------ */

export interface SongIssue {
  /** Ligne concernée (pour y sauter), `null` pour le morceau entier. */
  tick: number | null
  level: 'error' | 'warning' | 'info'
  text: string
}

const describe = (note: SongNote, tuning: Tuning) =>
  `${noteName(pitchClassAt(tuning, note.stringIndex, note.fret))} (corde ${stringNumber(tuning, note.stringIndex)}, case ${note.fret})`

/**
 * Ce qui empêcherait le morceau de se jouer comme prévu en combat : les règles
 * des notes tenues (une seule à la fois, jamais un dièse, ni sa touche ni son
 * couloir demandés pendant le maintien), et la longueur du morceau.
 */
export function songIssues(song: BossSong, tuning: Tuning = STANDARD_TUNING): SongIssue[] {
  const issues: SongIssue[] = []
  const notes = sortedNotes(song.notes)
  const gapTicks = (BOSS_RULES.hold.keyGapMs / ticksToMs(song, 1)) | 0
  const holds = notes.filter((note) => note.holdTicks)
  for (const hold of holds) {
    const pc = pitchClassAt(tuning, hold.stringIndex, hold.fret)
    const end = hold.tick + (hold.holdTicks ?? 0)
    if (isSharp(pc)) {
      issues.push({
        tick: hold.tick,
        level: 'error',
        text: `Note tenue sur un dièse, ${describe(hold, tuning)} : au clavier, Maj resterait enfoncée et changerait les autres notes.`,
      })
    }
    for (const other of notes) {
      if (other === hold || other.tick <= hold.tick || other.tick > end + gapTicks) continue
      if (other.holdTicks && other.tick <= end) {
        issues.push({
          tick: other.tick,
          level: 'error',
          text: `Deux notes tenues se chevauchent : ${describe(other, tuning)} commence avant la fin de ${describe(hold, tuning)}.`,
        })
      } else if (blockedByHold(pc, pitchClassAt(tuning, other.stringIndex, other.fret))) {
        issues.push({
          tick: other.tick,
          level: 'error',
          text: `${describe(other, tuning)} demande la touche de la note tenue (${noteName(pc)}).`,
        })
      } else if (other.fret === hold.fret && other.tick <= end) {
        issues.push({
          tick: other.tick,
          level: 'warning',
          text: `${describe(other, tuning)} monte dans le couloir de la note tenue (case ${hold.fret}).`,
        })
      }
    }
  }
  const loop = songLoop(song)
  if (song.backing?.loop && loop && loop !== song.backing.loop) {
    issues.push({
      tick: song.backing.loop.start,
      level: 'warning',
      text: 'La boucle du MIDI ne contient aucune note du boss : le morceau entier se répétera.',
    })
  }
  if (loop) {
    const after = notes.filter((note) => note.tick >= loop.end)
    if (after.length > 0) {
      issues.push({
        tick: after[0].tick,
        level: 'warning',
        text: `${after.length} note${after.length > 1 ? 's' : ''} après la fin de la boucle : elle${after.length > 1 ? 's' : ''} ne se jouera${after.length > 1 ? 'ont' : ''} pas.`,
      })
    }
  }
  const count = regularCount(song)
  if (count === 0) {
    issues.push({
      tick: null,
      level: 'info',
      text: 'Aucune note du boss : il en faut au moins une pour tester le morceau.',
    })
  } else if (count < BOSS_HITS) {
    issues.push({
      tick: null,
      level: 'info',
      text: `${count} note${count > 1 ? 's' : ''} du boss sur ${BOSS_HITS} réussites pour l’abattre : la boucle se répétera jusqu’à sa chute.`,
    })
  }
  return issues.sort((a, b) => (a.tick ?? -1) - (b.tick ?? -1))
}
