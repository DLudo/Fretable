import { BOSS_RULES } from '@/game/config'
import { bossChartLength, type ChartRules } from '@/game/boss/chart'
import type { BossNote } from '@/game/boss/types'
import type { ConsumableId } from '@/game/items/catalog'
import { CONSUMABLES } from '@/game/items/catalog'
import { WORLD, WORLDS, type World } from '@/game/levels/levels'
import { toPitchClass, type PitchClass } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING, type Tuning } from '@/game/music/tuning'
import { bpmOf, parseMidiFile, type MidiFileData, type MidiFileNote } from './smf'

/*
 * Morceau de boss écrit à la main dans l'éditeur (`?editor`). Les notes se
 * posent sur une grille musicale (ticks, `SONG_PPQ` par noire), au tempo du
 * fichier MIDI d'accompagnement ; au moment de jouer, elles deviennent une
 * partition de boss ordinaire (`BossNote`), jugée par le même réducteur.
 */

/** Résolution de la grille : ticks par noire (celle conseillée pour les MIDI des pistes). */
export const SONG_PPQ = 480

/** Tempo d'un morceau sans fichier MIDI (BPM). */
export const DEFAULT_SONG_BPM = 120

/** Note du morceau : une case du manche, posée sur la grille. */
export interface SongNote {
  /** Identifiant stable dans le morceau (sélection, butin). */
  id: number
  /** Instant où la frapper, en ticks depuis le début du morceau. */
  tick: number
  stringIndex: number
  fret: number
  /** Note tenue : durée du maintien, en ticks (absente pour une note simple). */
  holdTicks?: number
  /** Note bonus : triple si frappée, sans effet sur la vie, le boss ni le combo. */
  bonus?: true
  /** Butin : ce consommable gravite autour du fantôme ; frappée à temps, la note l'applique. */
  loot?: ConsumableId
}

/** Accord de la grille d'accompagnement : tenu de `tick` à `endTick`. */
export interface SongChord {
  tick: number
  endTick: number
  /** Note la plus grave, prise pour fondamentale. */
  root: PitchClass
  /** Classes de hauteur de l'accord, fondamentale d'abord. */
  tones: PitchClass[]
}

/** Texte daté du MIDI : marqueur de section, gamme (`KEY: E phrygian`). */
export interface SongText {
  tick: number
  text: string
}

/**
 * Zone 1 de l'éditeur, le fichier MIDI du morceau : son tempo et sa mesure,
 * qui calent la grille, et ce qu'il dit de l'harmonie (accords de la piste
 * `CHORDS`, ou de tout le fichier à défaut ; gammes `KEY:`), de la boucle
 * (`LOOP_START`, `LOOP_END`) et des sections.
 */
export interface SongBacking {
  fileName: string
  /** Premier tempo du fichier (BPM). */
  bpm: number
  /** Le fichier change de tempo en cours de route : seul le premier est retenu. */
  tempoChanges: boolean
  beatsPerBar: number
  chords: SongChord[]
  markers: SongText[]
  keys: SongText[]
  /** Boucle (`LOOP_START` → `LOOP_END`), en ticks du morceau. */
  loop: { start: number; end: number } | null
  /** Fin du fichier, en ticks du morceau. */
  endTick: number
}

/**
 * Zone 2 de l'éditeur, la bande audio du morceau, synchrone du MIDI (son
 * début est le tick 0) : jouée à la lecture. Le fichier lui-même reste dans le
 * navigateur (IndexedDB) ; le morceau n'en retient que le nom et la durée.
 */
export interface SongAudio {
  fileName: string
  durationMs: number
}

export interface BossSong {
  version: 1
  title: string
  /** Monde dont le boss joue le morceau : ses règles (notes bonus sur le temps, cases distinctes). */
  worldId: string
  /** Tempo du morceau (BPM), tiré du MIDI : à titre informatif, il cale la grille. */
  bpm: number
  /** Temps par mesure (4 en 4/4). */
  beatsPerBar: number
  notes: SongNote[]
  backing: SongBacking | null
  audio: SongAudio | null
}

export const EMPTY_SONG: BossSong = {
  version: 1,
  title: 'Nouveau morceau',
  worldId: WORLD.id,
  bpm: DEFAULT_SONG_BPM,
  beatsPerBar: 4,
  notes: [],
  backing: null,
  audio: null,
}

/** Monde du morceau (le palier 4 si l'identifiant est inconnu). */
export const songWorld = (song: Pick<BossSong, 'worldId'>): World =>
  WORLDS.find((world) => world.id === song.worldId) ?? WORLD

/** Durée d'un tick du morceau (ms). */
export const msPerTick = (bpm: number): number => 60_000 / (bpm * SONG_PPQ)

export const ticksToMs = (song: Pick<BossSong, 'bpm'>, ticks: number): number =>
  (ticks * 60_000) / (song.bpm * SONG_PPQ)

export const msToTicks = (song: Pick<BossSong, 'bpm'>, ms: number): number =>
  (ms * song.bpm * SONG_PPQ) / 60_000

/** Ticks d'une mesure. */
export const barTicks = (song: Pick<BossSong, 'beatsPerBar'>): number => song.beatsPerBar * SONG_PPQ

/** Classe de hauteur d'une note du morceau. */
export const songNotePc = (
  note: Pick<SongNote, 'stringIndex' | 'fret'>,
  tuning = STANDARD_TUNING,
) => pitchClassAt(tuning, note.stringIndex, note.fret)

/* ------------------------------------------------------------------------ */
/* Subdivisions de la grille.                                               */
/* ------------------------------------------------------------------------ */

export interface Subdivision {
  id: string
  label: string
  /** Pas de la grille, en ticks. */
  ticks: number
}

/** Pas de la grille, comme dans un séquenceur : 1/1 (ronde) à 1/32, et les triolets. */
export const SUBDIVISIONS: readonly Subdivision[] = [
  { id: '1/1', label: '1/1', ticks: SONG_PPQ * 4 },
  { id: '1/2', label: '1/2', ticks: SONG_PPQ * 2 },
  { id: '1/4', label: '1/4', ticks: SONG_PPQ },
  { id: '1/8', label: '1/8', ticks: SONG_PPQ / 2 },
  { id: '1/16', label: '1/16', ticks: SONG_PPQ / 4 },
  { id: '1/32', label: '1/32', ticks: SONG_PPQ / 8 },
  { id: '1/4T', label: '1/4 T', ticks: (SONG_PPQ * 2) / 3 },
  { id: '1/8T', label: '1/8 T', ticks: SONG_PPQ / 3 },
  { id: '1/16T', label: '1/16 T', ticks: SONG_PPQ / 6 },
]

export const DEFAULT_SUBDIVISION = SUBDIVISIONS[3]

export const subdivisionOf = (id: string): Subdivision =>
  SUBDIVISIONS.find((s) => s.id === id) ?? DEFAULT_SUBDIVISION

/** Ligne de la grille à ou avant `tick`. */
export const snapDown = (tick: number, step: number): number =>
  Math.floor(tick / step + 1e-6) * step

/** Ligne de la grille la plus proche de `tick`. */
export const snapNearest = (tick: number, step: number): number => Math.round(tick / step) * step

/** Position musicale lisible : « 3.2.1 » (mesure, temps, subdivision du temps), comptée à partir de 1. */
export function formatPosition(
  song: Pick<BossSong, 'beatsPerBar'>,
  tick: number,
  step: number,
): string {
  const bar = Math.floor(tick / barTicks(song))
  const inBar = tick - bar * barTicks(song)
  const beat = Math.floor(inBar / SONG_PPQ)
  const sub = Math.floor((inBar - beat * SONG_PPQ) / Math.min(step, SONG_PPQ))
  return `${bar + 1}.${beat + 1}.${sub + 1}`
}

/** Position en toutes lettres, à la noire près : « mesure 5, temps 2 ». */
export function describePosition(song: Pick<BossSong, 'beatsPerBar'>, tick: number): string {
  const bar = Math.floor(tick / barTicks(song))
  const beat = Math.floor((tick - bar * barTicks(song)) / SONG_PPQ)
  return `mesure ${bar + 1}, temps ${beat + 1}`
}

/* ------------------------------------------------------------------------ */
/* Partition de boss.                                                       */
/* ------------------------------------------------------------------------ */

/** Notes rangées dans l'ordre de leur instant. */
export const sortedNotes = (notes: readonly SongNote[]): SongNote[] =>
  [...notes].sort((a, b) => a.tick - b.tick || a.id - b.id)

/**
 * Boucle du morceau : celle des marqueurs du MIDI d'accompagnement, sinon tout
 * le morceau jusqu'à la fin de la mesure de sa dernière note.
 */
export function songLoop(song: BossSong): { start: number; end: number } | null {
  const notes = sortedNotes(song.notes)
  const backingLoop = song.backing?.loop
  if (backingLoop && backingLoop.end > backingLoop.start) {
    const inside = notes.some(
      (note) => !note.bonus && note.tick >= backingLoop.start && note.tick < backingLoop.end,
    )
    if (inside) return backingLoop
  }
  const last = notes.at(-1)
  if (!last) return null
  const bar = barTicks(song)
  const end = (Math.floor((last.tick + (last.holdTicks ?? 0)) / bar) + 1) * bar
  return { start: 0, end }
}

export interface SongChartOptions {
  /** Départ du combat (`performance.now()`). */
  startAt: number
  /** Règles du combat (trajets, fenêtres, notes bonus sur le temps). */
  rules: ChartRules
  /** Vie rendue en cours de combat (médiator neuf) : il faut d'autant plus de notes. */
  extraLife?: number
  tuning?: Tuning
  /**
   * Départ dans le morceau (ticks) : l'essai depuis le curseur de l'éditeur.
   * Les notes d'avant sont omises ; passé la fin de la boucle, le départ
   * revient à son début. 0 par défaut.
   */
  from?: number
}

/** Départ réel d'un morceau joué depuis `from` (voir `SongChartOptions.from`). */
export function songEntry(song: BossSong, from = 0): number {
  const loop = songLoop(song)
  if (loop && from >= loop.end) return loop.start
  return Math.max(0, from)
}

/**
 * Notes jouées depuis `from`, dans l'ordre, avec leur instant déroulé
 * (ticks) : l'introduction, puis la boucle répétée jusqu'à compter `needed`
 * notes du boss.
 */
function songTimeline(
  song: BossSong,
  needed: number,
  from: number,
): { note: SongNote; tick: number }[] {
  const notes = sortedNotes(song.notes)
  const loop = songLoop(song)
  const timeline: { note: SongNote; tick: number }[] = []
  let regular = 0
  const push = (note: SongNote, tick: number) => {
    timeline.push({ note, tick })
    if (!note.bonus) regular++
  }
  if (!loop) {
    notes.filter((note) => note.tick >= from).forEach((note) => push(note, note.tick))
    return timeline
  }
  notes
    .filter((note) => note.tick >= from && note.tick < loop.end)
    .forEach((note) => push(note, note.tick))
  const looped = notes.filter((note) => note.tick >= loop.start && note.tick < loop.end)
  const span = loop.end - loop.start
  for (let lap = 1; regular < needed && looped.some((n) => !n.bonus); lap++) {
    looped.forEach((note) => push(note, note.tick + lap * span))
  }
  return timeline
}

/**
 * Partition de boss d'un morceau : chaque note frappe à son instant musical,
 * son fantôme parti `travelMs` plus tôt (le trajet d'une note bonus
 * intercalée, plus court, pour une note bonus) ; les notes bonus tombent sur
 * le temps (`onBeat`) quand le monde le veut. Le morceau commence au départ du
 * combat, ou assez tard pour qu'aucun fantôme ne parte avant `startDelayMs`.
 *
 * Le combat dure tant que le boss tient debout : si le morceau compte moins
 * de notes qu'il n'en faut pour finir le combat quoi qu'il arrive
 * (`bossChartLength`), sa boucle (`songLoop`) se répète, comme la piste audio.
 * Les notes posées après la fin de la boucle ne se jouent alors pas.
 */
export function songToBossNotes(song: BossSong, options: SongChartOptions): BossNote[] {
  const { rules, startAt } = options
  const tuning = options.tuning ?? STANDARD_TUNING
  if (!song.notes.some((note) => !note.bonus)) return []
  const entry = songEntry(song, options.from)
  // Introduction, puis boucle répétée jusqu'à compter assez de notes du boss.
  const timeline = songTimeline(song, bossChartLength(rules, options.extraLife), entry)
  // Instant d'une note compté depuis le départ choisi.
  const msOf = (tick: number) => ticksToMs(song, tick - entry)
  const onBeat = rules.bonus.onBeat === true
  const travelOf = (bonus: boolean) => (bonus && !onBeat ? rules.bonus.travelMs : rules.travelMs)
  // Le morceau démarre au départ du combat, ou plus tard s'il le faut : aucun
  // fantôme ne part avant le délai de départ.
  const lead = Math.max(
    0,
    ...timeline.map(
      ({ note, tick }) => rules.startDelayMs + travelOf(note.bonus === true) - msOf(tick),
    ),
  )
  const origin = startAt + lead
  return timeline.map(({ note, tick }, index) => {
    const bonus = note.bonus === true
    const hitAt = origin + msOf(tick)
    const holdMs = !bonus && note.holdTicks ? ticksToMs(song, note.holdTicks) : 0
    return {
      id: index + 1,
      stringIndex: note.stringIndex,
      fret: note.fret,
      pc: pitchClassAt(tuning, note.stringIndex, note.fret),
      launchAt: hitAt - travelOf(bonus),
      hitAt,
      ...(bonus ? { bonus: true as const, ...(onBeat ? { onBeat: true as const } : {}) } : {}),
      ...(holdMs > 0 ? { holdMs } : {}),
      ...(note.loot && !bonus ? { loot: note.loot } : {}),
    }
  })
}

/**
 * Premier instant de la partition d'un morceau joué depuis `from` (ticks,
 * déroulé si la première note jouée tombe au tour suivant de la boucle) :
 * celui de sa première note. La bande audio se cale dessus (voir
 * `songToBossNotes`).
 */
export function songStartTick(song: BossSong, from = 0): number | null {
  return songTimeline(song, 1, songEntry(song, from))[0]?.tick ?? null
}

/** Notes du boss (hors bonus) que le morceau joue d'une traite, sans boucler. */
export const regularCount = (song: Pick<BossSong, 'notes'>): number =>
  song.notes.filter((note) => !note.bonus).length

/** Réussites qu'il faut pour abattre le boss. */
export const BOSS_HITS = BOSS_RULES.bossLife

/* ------------------------------------------------------------------------ */
/* Import des fichiers MIDI.                                                */
/* ------------------------------------------------------------------------ */

/** Ticks du fichier ramenés à la grille du morceau. */
const rescale = (data: Pick<MidiFileData, 'ppq'>) => (tick: number) =>
  Math.round((tick * SONG_PPQ) / data.ppq)

/** Tempo affiché : arrondi au centième. */
const roundBpm = (bpm: number) => Math.round(bpm * 100) / 100

const isChordTrack = (name: string) => /^chords?$/i.test(name.trim())

/**
 * Accords d'une liste de notes : chaque groupe de notes attaquées ensemble
 * (à `tolerance` ticks près) forme un accord, tenu jusqu'au suivant.
 */
export function chordsOf(
  notes: readonly Pick<MidiFileNote, 'tick' | 'durationTicks' | 'midi'>[],
  tolerance: number,
): SongChord[] {
  const sorted = [...notes].sort((a, b) => a.tick - b.tick || a.midi - b.midi)
  const groups: (typeof sorted)[] = []
  for (const note of sorted) {
    const group = groups.at(-1)
    if (group && note.tick - group[0].tick <= tolerance) group.push(note)
    else groups.push([note])
  }
  return groups.map((group, i) => {
    const lowest = group.reduce((low, note) => (note.midi < low.midi ? note : low))
    const root = toPitchClass(lowest.midi)
    const tones = [
      root,
      ...new Set(group.map((note) => toPitchClass(note.midi)).filter((pc) => pc !== root)),
    ]
    const start = group[0].tick
    const sounding = Math.max(...group.map((note) => note.tick + note.durationTicks))
    const next = groups[i + 1]?.[0].tick
    return { tick: start, endTick: next ?? sounding, root, tones }
  })
}

/** Accompagnement (zone 1) tiré d'un fichier MIDI. */
export function backingFromMidi(data: MidiFileData, fileName: string): SongBacking {
  const at = rescale(data)
  const chordTrack = data.tracks.find((track) => isChordTrack(track.name))
  const source = chordTrack ? chordTrack.notes : data.tracks.flatMap((track) => track.notes)
  const chords = chordsOf(source, data.ppq / 16).map((chord) => ({
    ...chord,
    tick: at(chord.tick),
    endTick: at(chord.endTick),
  }))
  const marker = (name: string) =>
    data.markers.find((m) => m.text.trim().toUpperCase() === name)?.tick
  const loopStart = marker('LOOP_START')
  const loopEnd = marker('LOOP_END')
  const keyed = [...data.markers, ...data.texts].filter((t) => /^key\s*:/i.test(t.text))
  const distinctTempos = new Set(data.tempos.map((t) => t.usPerQuarter))
  const signature = data.timeSignatures[0]
  return {
    fileName,
    bpm: roundBpm(bpmOf(data.tempos[0].usPerQuarter)),
    tempoChanges: distinctTempos.size > 1,
    // Mesure en noires (6/8 → 3 noires) ; au moins un temps.
    beatsPerBar: Math.max(1, Math.round((signature.numerator * 4) / signature.denominator)),
    chords,
    markers: data.markers
      .filter((m) => !/^key\s*:/i.test(m.text))
      .map((m) => ({ tick: at(m.tick), text: m.text })),
    keys: keyed
      .map((t) => ({ tick: at(t.tick), text: t.text.replace(/^key\s*:\s*/i, '') }))
      .sort((a, b) => a.tick - b.tick),
    loop:
      loopStart !== undefined && loopEnd !== undefined && loopEnd > loopStart
        ? { start: at(loopStart), end: at(loopEnd) }
        : null,
    endTick: at(data.endTick),
  }
}

/** Lit le fichier MIDI du morceau (zone 1). Lève `MidiFileError` s'il est illisible. */
export const readSongMidi = (bytes: ArrayBuffer | Uint8Array, fileName: string): SongBacking =>
  backingFromMidi(parseMidiFile(bytes), fileName)

/** Tempo et mesure du morceau : ceux de son fichier MIDI, sinon 120 BPM en 4/4. */
export function withMidiTiming(song: BossSong): BossSong {
  const bpm = song.backing?.bpm ?? DEFAULT_SONG_BPM
  const beatsPerBar = song.backing?.beatsPerBar ?? 4
  return bpm === song.bpm && beatsPerBar === song.beatsPerBar ? song : { ...song, bpm, beatsPerBar }
}

/* ------------------------------------------------------------------------ */
/* Fichier du morceau (JSON).                                               */
/* ------------------------------------------------------------------------ */

const CONSUMABLE_IDS = new Set<string>(CONSUMABLES.map((item) => item.id))
const isInt = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

function parseNote(raw: unknown, tuning: Tuning, lastFret: number): SongNote | null {
  if (typeof raw !== 'object' || raw === null) return null
  const data = raw as Record<string, unknown>
  if (!isInt(data.id, 1, Number.MAX_SAFE_INTEGER)) return null
  if (!isInt(data.tick, 0, Number.MAX_SAFE_INTEGER)) return null
  if (!isInt(data.stringIndex, 0, tuning.strings.length - 1)) return null
  if (!isInt(data.fret, 1, lastFret)) return null
  const note: SongNote = {
    id: data.id,
    tick: data.tick,
    stringIndex: data.stringIndex,
    fret: data.fret,
  }
  if (isInt(data.holdTicks, 1, Number.MAX_SAFE_INTEGER)) note.holdTicks = data.holdTicks
  if (data.bonus === true) note.bonus = true
  if (typeof data.loot === 'string' && CONSUMABLE_IDS.has(data.loot)) {
    note.loot = data.loot as ConsumableId
  }
  return note
}

const isPc = (value: unknown): value is PitchClass => isInt(value, 0, 11)
const isTick = (value: unknown): value is number => isInt(value, 0, Number.MAX_SAFE_INTEGER)

function parseTexts(raw: unknown): SongText[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    const { tick, text } = (item ?? {}) as Record<string, unknown>
    return isTick(tick) && typeof text === 'string' ? [{ tick, text: text.slice(0, 120) }] : []
  })
}

/** Relit l'accompagnement stocké avec le morceau ; `null` s'il est illisible. */
function parseBacking(raw: unknown): SongBacking | null {
  if (typeof raw !== 'object' || raw === null) return null
  const data = raw as Record<string, unknown>
  if (typeof data.bpm !== 'number' || !(data.bpm > 0) || !Array.isArray(data.chords)) return null
  const chords = data.chords.flatMap((item): SongChord[] => {
    const { tick, endTick, root, tones } = (item ?? {}) as Record<string, unknown>
    if (!isTick(tick) || !isTick(endTick) || !isPc(root) || !Array.isArray(tones)) return []
    return [{ tick, endTick, root, tones: tones.filter(isPc) }]
  })
  const loop = data.loop as Record<string, unknown> | null | undefined
  return {
    fileName: typeof data.fileName === 'string' ? data.fileName : '',
    bpm: data.bpm,
    tempoChanges: data.tempoChanges === true,
    beatsPerBar: isInt(data.beatsPerBar, 1, 32) ? data.beatsPerBar : 4,
    chords,
    markers: parseTexts(data.markers),
    keys: parseTexts(data.keys),
    loop:
      loop && isTick(loop.start) && isTick(loop.end) && loop.end > loop.start
        ? { start: loop.start, end: loop.end }
        : null,
    endTick: isTick(data.endTick) ? data.endTick : 0,
  }
}

/** Relit la bande audio notée avec le morceau ; `null` si elle est illisible. */
function parseAudio(raw: unknown): SongAudio | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { fileName, durationMs } = raw as Record<string, unknown>
  return typeof fileName === 'string' && typeof durationMs === 'number' && durationMs >= 0
    ? { fileName, durationMs }
    : null
}

/**
 * Relit un morceau (stockage, fichier importé) ; `null` s'il est illisible.
 * Les notes invalides sont écartées, et une seule note est gardée par ligne.
 */
export function parseSong(raw: string | null, tuning = STANDARD_TUNING): BossSong | null {
  if (!raw) return null
  try {
    const data = JSON.parse(raw) as Record<string, unknown> | null
    if (typeof data !== 'object' || data === null || data.version !== 1) return null
    if (!Array.isArray(data.notes)) return null
    const seen = new Set<number>()
    const ids = new Set<number>()
    const notes: SongNote[] = []
    for (const raw of data.notes) {
      const note = parseNote(raw, tuning, 12)
      if (!note || seen.has(note.tick) || ids.has(note.id)) continue
      seen.add(note.tick)
      ids.add(note.id)
      notes.push(note)
    }
    const bpm = typeof data.bpm === 'number' && data.bpm > 0 && data.bpm < 1000 ? data.bpm : null
    return {
      ...EMPTY_SONG,
      title: typeof data.title === 'string' ? data.title.slice(0, 120) : EMPTY_SONG.title,
      worldId:
        typeof data.worldId === 'string' && WORLDS.some((w) => w.id === data.worldId)
          ? data.worldId
          : EMPTY_SONG.worldId,
      bpm: bpm ?? DEFAULT_SONG_BPM,
      beatsPerBar: isInt(data.beatsPerBar, 1, 32) ? data.beatsPerBar : 4,
      notes: sortedNotes(notes),
      backing: parseBacking(data.backing),
      audio: parseAudio(data.audio),
    }
  } catch {
    return null
  }
}

/** Fichier du morceau, à exporter. */
export const serializeSong = (song: BossSong): string => JSON.stringify(song, null, 2)
