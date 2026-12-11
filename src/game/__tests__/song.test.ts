import { describe, expect, it } from 'vitest'

import { BOSS_RULES } from '@/game/config'
import { bossChartLength } from '@/game/boss/chart'
import { bossRulesFor } from '@/game/boss/useBossGame'
import { WORLDS } from '@/game/levels/levels'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'
import { seededRandom } from '@/lib/random'
import {
  backingFromMidi,
  chordsOf,
  cyclePosition,
  EMPTY_SONG,
  formatPosition,
  autoFill,
  autoRhythm,
  AUTO_LEVELS,
  copyNotes,
  moveNotes,
  pasteNotes,
  removeNotes,
  setNotesBonus,
  chordLabel,
  chordPool,
  parseKey,
  holdUntil,
  MidiFileError,
  parseMidiFile,
  parseSong,
  placeNote,
  positionsOf,
  removeNoteAt,
  serializeSong,
  setNoteLoot,
  songIssues,
  songLoop,
  songEntry,
  songStartTick,
  songToBossNotes,
  describePosition,
  SONG_PPQ,
  tickToMs,
  withMidiTiming,
  writeNote,
  type BossSong,
} from '@/game/song'

/* ------------------------------------------------------------------------ */
/* Fabrique de fichiers MIDI pour les tests.                                 */
/* ------------------------------------------------------------------------ */

const vlq = (value: number): number[] => {
  const bytes = [value & 0x7f]
  while ((value >>= 7) > 0) bytes.unshift((value & 0x7f) | 0x80)
  return bytes
}
const text = (s: string) => [...new TextEncoder().encode(s)]
const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]
const u16 = (n: number) => [(n >>> 8) & 0xff, n & 0xff]

type Event = [delta: number, ...bytes: number[]]
const meta = (delta: number, type: number, data: number[]): Event => [
  delta,
  0xff,
  type,
  ...vlq(data.length),
  ...data,
]
const track = (events: Event[]) => {
  const body = events.flatMap(([delta, ...bytes]) => [...vlq(delta), ...bytes])
  const withEnd = [...body, 0, 0xff, 0x2f, 0]
  return [...text('MTrk'), ...u32(withEnd.length), ...withEnd]
}
const midiFile = (ppq: number, tracks: number[][], format = 1) =>
  new Uint8Array([
    ...text('MThd'),
    ...u32(6),
    ...u16(format),
    ...u16(tracks.length),
    ...u16(ppq),
    ...tracks.flat(),
  ])

/** 125 BPM : 480 000 µs par noire. */
const TEMPO_125 = [0x07, 0x53, 0x00]

const FILE = midiFile(96, [
  track([
    meta(0, 0x51, TEMPO_125),
    meta(0, 0x58, [3, 2, 24, 8]), // 3/4
    meta(0, 0x06, text('LOOP_START')),
    meta(96 * 6, 0x06, text('LOOP_END')),
  ]),
  track([
    meta(0, 0x03, text('CHORDS')),
    meta(0, 0x01, text('KEY: E phrygian')),
    // Mi mineur plaqué (Mi, Sol, Si) sur une mesure, en statut courant pour les suivantes.
    [0, 0x90, 52, 90],
    [0, 55, 90],
    [0, 59, 90],
    [288, 0x80, 52, 0],
    [0, 55, 0],
    [0, 59, 0],
    // Do majeur, relâché par des « note on » de vélocité nulle.
    [0, 0x90, 48, 80],
    [0, 52, 80],
    [0, 55, 80],
    [288, 48, 0],
    [0, 52, 0],
    [0, 55, 0],
  ]),
])

describe('fichier MIDI', () => {
  const file = FILE

  it('lit tempo, mesure, marqueurs, textes et notes', () => {
    const data = parseMidiFile(file)
    expect(data.ppq).toBe(96)
    expect(data.tempos).toEqual([{ tick: 0, usPerQuarter: 480_000 }])
    expect(data.timeSignatures).toEqual([{ tick: 0, numerator: 3, denominator: 4 }])
    expect(data.markers.map((m) => [m.tick, m.text])).toEqual([
      [0, 'LOOP_START'],
      [576, 'LOOP_END'],
    ])
    expect(data.texts[0].text).toBe('KEY: E phrygian')
    const chords = data.tracks[1]
    expect(chords.name).toBe('CHORDS')
    expect(chords.notes.map((n) => [n.tick, n.midi, n.durationTicks])).toEqual([
      [0, 52, 288],
      [0, 55, 288],
      [0, 59, 288],
      [288, 48, 288],
      [288, 52, 288],
      [288, 55, 288],
    ])
    expect(data.endTick).toBe(576)
  })

  it('convertit les ticks en millisecondes selon la carte des tempos', () => {
    expect(tickToMs({ ppq: 96, tempos: [{ tick: 0, usPerQuarter: 480_000 }] }, 96)).toBe(480)
    const map = {
      ppq: 100,
      tempos: [
        { tick: 0, usPerQuarter: 500_000 },
        { tick: 200, usPerQuarter: 250_000 },
      ],
    }
    expect(tickToMs(map, 300)).toBe(1000 + 250)
  })

  it('tire l’accompagnement : accords, mesure, boucle et gamme', () => {
    const backing = backingFromMidi(parseMidiFile(file), 'boss.mid')
    expect(backing.bpm).toBe(125)
    expect(backing.beatsPerBar).toBe(3)
    expect(backing.tempoChanges).toBe(false)
    // 96 ticks par noire dans le fichier, 480 dans le morceau.
    expect(backing.loop).toEqual({ start: 0, end: 6 * SONG_PPQ })
    expect(backing.keys).toEqual([{ tick: 0, text: 'E phrygian' }])
    expect(backing.chords).toEqual([
      { tick: 0, endTick: 3 * SONG_PPQ, root: 4, tones: [4, 7, 11] },
      { tick: 3 * SONG_PPQ, endTick: 6 * SONG_PPQ, root: 0, tones: [0, 4, 7] },
    ])
  })

  it('refuse ce qui n’est pas un MIDI, ou un MIDI tronqué', () => {
    expect(() => parseMidiFile(new TextEncoder().encode('pas un midi du tout'))).toThrow(
      MidiFileError,
    )
    expect(() => parseMidiFile(file.subarray(0, file.length - 20))).toThrow(MidiFileError)
  })

  it('regroupe en accords les notes attaquées ensemble', () => {
    const chords = chordsOf(
      [
        { tick: 0, durationTicks: 100, midi: 45 },
        { tick: 2, durationTicks: 100, midi: 52 },
        { tick: 1, durationTicks: 100, midi: 48 },
        { tick: 100, durationTicks: 50, midi: 43 },
      ],
      5,
    )
    expect(chords).toEqual([
      { tick: 0, endTick: 100, root: 9, tones: [9, 0, 4] },
      { tick: 100, endTick: 150, root: 7, tones: [7] },
    ])
  })
})

/* ------------------------------------------------------------------------ */
/* Morceau et partition de boss.                                             */
/* ------------------------------------------------------------------------ */

const song = (notes: BossSong['notes'], extra: Partial<BossSong> = {}): BossSong => ({
  ...EMPTY_SONG,
  notes,
  ...extra,
})

describe('morceau de boss', () => {
  const world = WORLDS.find((w) => w.tier === 4)!
  const rules = bossRulesFor(world)

  it('devient une partition de boss jouable, calée sur le tempo', () => {
    // 120 BPM : une noire = 500 ms.
    const chart = songToBossNotes(
      song([
        { id: 1, tick: 0, stringIndex: 0, fret: 3 },
        { id: 2, tick: SONG_PPQ, stringIndex: 1, fret: 5, holdTicks: SONG_PPQ * 2 },
        { id: 3, tick: SONG_PPQ * 2, stringIndex: 2, fret: 4, bonus: true, loot: 'beer' },
        { id: 4, tick: SONG_PPQ * 3, stringIndex: 3, fret: 2, loot: 'lamps' },
      ]),
      { startAt: 1000, rules },
    )
    // La première note part au plus tôt après le délai de départ.
    const origin = 1000 + rules.startDelayMs + rules.travelMs
    expect(chart[0]).toMatchObject({
      id: 1,
      stringIndex: 0,
      fret: 3,
      pc: 7,
      hitAt: origin,
      launchAt: origin - rules.travelMs,
    })
    expect(chart[1]).toMatchObject({ hitAt: origin + 500, holdMs: 1000 })
    // Note bonus intercalée : trajet plus court, et jamais de butin.
    expect(chart[2]).toMatchObject({ bonus: true, hitAt: origin + 1000 })
    expect(chart[2].launchAt).toBe(origin + 1000 - rules.bonus.travelMs)
    expect(chart[2].loot).toBeUndefined()
    expect(chart[2].onBeat).toBeUndefined()
    expect(chart[3]).toMatchObject({ loot: 'lamps', hitAt: origin + 1500 })
    expect(chart.every((note) => note.launchAt >= 1000 + rules.startDelayMs)).toBe(true)
  })

  it('boucle jusqu’à compter assez de notes pour finir le combat', () => {
    const notes = [0, 1, 2, 3].map((beat) => ({
      id: beat + 1,
      tick: beat * SONG_PPQ,
      stringIndex: 2,
      fret: 2 + beat,
    }))
    const chart = songToBossNotes(song(notes), { startAt: 0, rules })
    expect(chart.filter((n) => !n.bonus).length).toBeGreaterThanOrEqual(bossChartLength(rules))
    // Une mesure de 4/4 par tour : la cinquième note reprend la première, une mesure plus tard.
    expect(chart[4].hitAt - chart[0].hitAt).toBe(2000)
    expect(chart[4].fret).toBe(chart[0].fret)
    expect(chart.map((n) => n.id)).toEqual(chart.map((_, i) => i + 1))
  })

  it('suit la boucle du MIDI, l’introduction jouée une fois', () => {
    const notes = [0, 4, 8].map((beat, i) => ({
      id: i + 1,
      tick: beat * SONG_PPQ,
      stringIndex: 1,
      fret: 5 + i,
    }))
    const backing = {
      fileName: 'a.mid',
      bpm: 120,
      tempoChanges: false,
      beatsPerBar: 4,
      chords: [],
      markers: [],
      keys: [],
      loop: { start: 4 * SONG_PPQ, end: 12 * SONG_PPQ },
      endTick: 12 * SONG_PPQ,
    }
    const s = song(notes, { backing })
    expect(songLoop(s)).toEqual(backing.loop)
    const chart = songToBossNotes(s, { startAt: 0, rules })
    expect(chart.slice(0, 5).map((n) => n.fret)).toEqual([5, 6, 7, 6, 7])
  })

  it('se joue depuis le curseur, la bande audio calée sur le même départ', () => {
    const notes = [0, 4, 8, 10].map((beat, i) => ({
      id: i + 1,
      tick: beat * SONG_PPQ,
      stringIndex: 1,
      fret: 5 + i,
    }))
    const backing = {
      fileName: 'a.mid',
      bpm: 120,
      tempoChanges: false,
      beatsPerBar: 4,
      chords: [],
      markers: [],
      keys: [],
      loop: { start: 4 * SONG_PPQ, end: 12 * SONG_PPQ },
      endTick: 12 * SONG_PPQ,
    }
    const s = song(notes, { backing })
    const origin = rules.startDelayMs + rules.travelMs
    // Depuis le troisième temps de la boucle : l'introduction et la première note sont omises.
    const chart = songToBossNotes(s, { startAt: 0, rules, from: 6 * SONG_PPQ })
    expect(chart.slice(0, 4).map((n) => n.fret)).toEqual([7, 8, 6, 7])
    // Le départ compte comme le début : la première note arrive dès son trajet fait.
    expect(chart[0].hitAt).toBe(origin)
    expect(chart[2].hitAt - chart[0].hitAt).toBe(2000)
    expect(songEntry(s, 6 * SONG_PPQ)).toBe(6 * SONG_PPQ)
    expect(songStartTick(s, 6 * SONG_PPQ)).toBe(8 * SONG_PPQ)
    // Après la dernière note de la boucle, la première note jouée est celle du tour suivant.
    expect(songStartTick(s, 11 * SONG_PPQ)).toBe(12 * SONG_PPQ)
    expect(songToBossNotes(s, { startAt: 0, rules, from: 11 * SONG_PPQ })[0]).toMatchObject({
      fret: 6,
      hitAt: origin,
    })
    // Passé la fin de la boucle (rien n'y est joué), l'essai part du début de la boucle.
    expect(songEntry(s, 20 * SONG_PPQ)).toBe(4 * SONG_PPQ)
    expect(songToBossNotes(s, { startAt: 0, rules, from: 20 * SONG_PPQ })[0].fret).toBe(6)
    expect(describePosition(s, 6 * SONG_PPQ)).toBe('mesure 2, temps 3')
  })

  it('pose les notes bonus sur le temps quand le monde le veut', () => {
    const late = WORLDS.find((w) => w.tier === BOSS_RULES.bonus.onBeatFromTier)!
    const lateRules = bossRulesFor(late)
    const chart = songToBossNotes(
      song([
        { id: 1, tick: 0, stringIndex: 0, fret: 3 },
        { id: 2, tick: SONG_PPQ, stringIndex: 0, fret: 5, bonus: true },
      ]),
      { startAt: 0, rules: lateRules },
    )
    expect(chart[1]).toMatchObject({ bonus: true, onBeat: true })
    expect(chart[1].hitAt - chart[1].launchAt).toBe(lateRules.travelMs)
  })

  it('ne rend rien sans note du boss', () => {
    expect(songToBossNotes(song([]), { startAt: 0, rules })).toEqual([])
    expect(
      songToBossNotes(song([{ id: 1, tick: 0, stringIndex: 0, fret: 1, bonus: true }]), {
        startAt: 0,
        rules,
      }),
    ).toEqual([])
  })

  it('dit la position musicale', () => {
    expect(formatPosition({ beatsPerBar: 4 }, 0, SONG_PPQ / 4)).toBe('1.1.1')
    expect(formatPosition({ beatsPerBar: 4 }, SONG_PPQ * 5 + SONG_PPQ / 2, SONG_PPQ / 4)).toBe(
      '2.2.3',
    )
  })

  it('prend tempo et mesure du MIDI', () => {
    const timed = withMidiTiming(
      song([], { backing: backingFromMidi(parseMidiFile(FILE), 'a.mid') }),
    )
    expect(timed.bpm).toBe(125)
    expect(timed.beatsPerBar).toBe(3)
    expect(withMidiTiming(song([], { bpm: 90 })).bpm).toBe(120)
  })

  it('s’enregistre et se relit, sans note invalide ni deux notes par ligne', () => {
    const s = song([
      { id: 1, tick: 0, stringIndex: 0, fret: 3, loot: 'pick' },
      { id: 2, tick: 240, stringIndex: 5, fret: 12, holdTicks: 960 },
    ])
    expect(parseSong(serializeSong(s))).toEqual(s)
    const raw = JSON.parse(serializeSong(s)) as { notes: unknown[] }
    raw.notes.push(
      { id: 3, tick: 0, stringIndex: 1, fret: 1 },
      { id: 4, tick: 480, stringIndex: 9, fret: 1 },
      { id: 5, tick: 720, stringIndex: 1, fret: 0 },
      { id: 6, tick: 960, stringIndex: 1, fret: 2, loot: 'nope' },
    )
    const parsed = parseSong(JSON.stringify(raw))!
    expect(parsed.notes.map((n) => n.id)).toEqual([1, 2, 6])
    expect(parsed.notes[2].loot).toBeUndefined()
    expect(parseSong('{oups')).toBeNull()
    expect(parseSong('{"version":2,"notes":[]}')).toBeNull()
  })
})

describe('gestes de l’éditeur', () => {
  it('place une note au plus près de la précédente', () => {
    // Sol (7) près de la corde de La, case 5 : corde de Ré, case 5.
    expect(placeNote(7, { stringIndex: 1, fret: 5 })).toEqual({ stringIndex: 2, fret: 5 })
    // Sans note avant : vers la case 5.
    expect(placeNote(9, null).fret).toBe(5)
    // Derniers paliers : jamais la case de la précédente.
    expect(placeNote(7, { stringIndex: 1, fret: 5 }, { distinctFret: true }).fret).not.toBe(5)
  })

  it('fait défiler les cases d’une même note', () => {
    const all = positionsOf(0)
    expect(all.length).toBeGreaterThan(3)
    const second = cyclePosition(all[0], 1)
    expect(second).toEqual(all[1])
    expect(cyclePosition(all[0], -1)).toEqual(all.at(-1))
  })

  it('écrit une note par ligne, la tient, lui donne un butin, l’efface', () => {
    let s = EMPTY_SONG
    s = writeNote(s, { tick: 0, stringIndex: 0, fret: 3 }).song
    const { song: replaced, note } = writeNote(s, { tick: 0, stringIndex: 1, fret: 3 })
    expect(replaced.notes).toHaveLength(1)
    expect(replaced.notes[0]).toEqual(note)
    s = holdUntil(replaced, note.id, SONG_PPQ * 2)
    expect(s.notes[0].holdTicks).toBe(SONG_PPQ * 2)
    s = holdUntil(s, note.id, 0)
    expect(s.notes[0].holdTicks).toBeUndefined()
    s = setNoteLoot(s, note.id, 'echo')
    expect(s.notes[0].loot).toBe('echo')
    s = setNoteLoot(s, note.id, null)
    expect(s.notes[0].loot).toBeUndefined()
    expect(removeNoteAt(s, 0).notes).toEqual([])
  })

  it('une note bonus ne porte ni butin ni maintien', () => {
    const { song: s, note } = writeNote(EMPTY_SONG, {
      tick: 0,
      stringIndex: 0,
      fret: 3,
      bonus: true,
      loot: 'beer',
    })
    expect(note.loot).toBeUndefined()
    expect(holdUntil(s, note.id, SONG_PPQ)).toBe(s)
  })

  it('mode auto : une note de l’accord par temps, groupées sur le manche', () => {
    const backing = backingFromMidi(parseMidiFile(FILE), 'boss.mid')
    const s = song([{ id: 1, tick: SONG_PPQ, stringIndex: 0, fret: 1 }], {
      backing,
      beatsPerBar: 3,
    })
    let seed = 0
    const quarters = { base: 1, split: 0 }
    const filled = autoFill(s, quarters, { random: () => (seed++ % 7) / 7 })
    // Boucle du MIDI : deux mesures de 3/4, six noires, qui remplacent la note écrite.
    expect(filled.added).toBe(6)
    expect(filled.removed).toBe(1)
    const notes = filled.song.notes
    expect(notes.map((n) => n.tick)).toEqual([0, 1, 2, 3, 4, 5].map((beat) => beat * SONG_PPQ))
    const pcs = notes.map((n) => pitchClassAt(STANDARD_TUNING, n.stringIndex, n.fret))
    // Premier temps de chaque mesure : la fondamentale (Mi, puis Do).
    expect(pcs[0]).toBe(4)
    expect(pcs[3]).toBe(0)
    // Les autres dans l'accord, jamais deux fois la même d'affilée.
    pcs.slice(1, 3).forEach((pc, i) => {
      expect([4, 7, 11, 5]).toContain(pc)
      expect(pc).not.toBe(pcs[i])
    })
    pcs.slice(4).forEach((pc) => expect([0, 4, 7]).toContain(pc))
    notes.slice(1).forEach((note, i) => {
      expect(Math.abs(note.fret - notes[i].fret)).toBeLessThanOrEqual(BOSS_RULES.reachFrets)
      // Jamais deux notes d'affilée dans le même couloir.
      expect(note.fret).not.toBe(notes[i].fret)
    })
    expect(autoFill(song([]), quarters).added).toBe(0)
  })

  it('mode auto : le rythme de chaque niveau', () => {
    const bar = 4 * SONG_PPQ
    const s = song([])
    const range = { start: 0, end: 2 * bar }
    const beats = (ticks: number[]) => ticks.map((t) => t / SONG_PPQ)
    // Rondes seules, puis toutes divisées en blanches.
    expect(beats(autoRhythm(s, range, { base: 4, split: 0 }))).toEqual([0, 4])
    expect(beats(autoRhythm(s, range, { base: 4, split: 1 }))).toEqual([0, 2, 4, 6])
    expect(beats(autoRhythm(s, range, { base: 1, split: 1 }))).toHaveLength(16)
    // En 3/4, la ronde se réduit à la mesure (blanche + noire une fois divisée),
    // et la blanche laisse une noire en fin de mesure.
    const waltz = song([], { beatsPerBar: 3 })
    const one = { start: 0, end: 3 * SONG_PPQ }
    expect(beats(autoRhythm(waltz, one, { base: 4, split: 1 }))).toEqual([0, 2])
    expect(beats(autoRhythm(waltz, one, { base: 2, split: 1 }))).toEqual([0, 1, 2])
    // Une boucle qui commence en cours de mesure ne garde que ses propres notes.
    expect(beats(autoRhythm(s, { start: 2 * SONG_PPQ, end: bar }, { base: 1, split: 0 }))).toEqual([
      2, 3,
    ])
    // Les niveaux se densifient de l'un à l'autre, d'une part exacte de valeurs divisées :
    // sur huit mesures, 8 rondes dont 2 puis 4 divisées, 16 blanches, 32 noires.
    const eight = { start: 0, end: 8 * bar }
    for (const seed of [1, 7, 42]) {
      const counts = AUTO_LEVELS.map(
        (level) => autoRhythm(s, eight, level, seededRandom(seed)).length,
      )
      expect(counts).toEqual([10, 12, 20, 24, 40, 48])
    }
  })

  it('sélection : effacer, rendre bonus, copier-coller, déplacer', () => {
    const s = song([
      { id: 1, tick: 0, stringIndex: 0, fret: 1, loot: 'beer' },
      { id: 2, tick: SONG_PPQ, stringIndex: 1, fret: 3, holdTicks: SONG_PPQ },
      { id: 3, tick: 2 * SONG_PPQ, stringIndex: 2, fret: 5 },
    ])
    const picked = new Set([1, 2])
    expect(removeNotes(s, picked).notes.map((n) => n.id)).toEqual([3])
    const bonus = setNotesBonus(s, picked, true)
    expect(bonus.notes.slice(0, 2)).toEqual([
      { id: 1, tick: 0, stringIndex: 0, fret: 1, bonus: true },
      { id: 2, tick: SONG_PPQ, stringIndex: 1, fret: 3, bonus: true },
    ])
    expect(setNotesBonus(bonus, picked, false).notes[0].bonus).toBeUndefined()
    // Copier deux notes, les coller deux temps plus loin : la troisième est remplacée.
    const clip = copyNotes(s, picked)
    expect(clip.map((n) => n.tick)).toEqual([0, SONG_PPQ])
    const pasted = pasteNotes(s, clip, 2 * SONG_PPQ)
    expect(pasted.song.notes.map((n) => [n.tick, n.fret])).toEqual([
      [0, 1],
      [SONG_PPQ, 3],
      [2 * SONG_PPQ, 1],
      [3 * SONG_PPQ, 3],
    ])
    expect([...pasted.ids]).toEqual(pasted.song.notes.slice(2).map((n) => n.id))
    // Déplacer d'un bloc ; refusé sur une ligne écrite hors sélection, ou avant le début.
    const moved = moveNotes(s, new Set([3]), SONG_PPQ)
    expect(moved.notes.at(-1)?.tick).toBe(3 * SONG_PPQ)
    expect(moveNotes(s, new Set([2, 3]), SONG_PPQ).notes.map((n) => n.tick)).toEqual(
      [0, 2, 3].map((beat) => beat * SONG_PPQ),
    )
    expect(moveNotes(s, new Set([3]), -SONG_PPQ)).toBe(s)
    expect(moveNotes(s, new Set([1]), -SONG_PPQ)).toBe(s)
  })

  it('lit les gammes et nomme les accords', () => {
    expect(parseKey('E phrygian')).toEqual({ root: 4, intervals: [0, 1, 3, 5, 7, 8, 10] })
    expect(parseKey('F# locrian')?.root).toBe(6)
    expect(parseKey('Bb major')?.root).toBe(10)
    expect(parseKey('Dm')?.intervals).toEqual([0, 2, 3, 5, 7, 8, 10])
    expect(parseKey('Q major')).toBeNull()
    expect(chordLabel({ root: 4, tones: [4, 7, 11] })).toBe('Mi m')
    expect(chordLabel({ root: 7, tones: [7, 11, 2, 5] })).toBe('Sol 7')
    expect(chordLabel({ root: 2, tones: [2, 9] })).toBe('Ré 5')
    // Power chord de Mi : la gamme phrygienne de Mi lui donne sa tierce mineure.
    expect(chordPool({ root: 4, tones: [4, 11] }, parseKey('E phrygian'))).toEqual([4, 11, 7])
    expect(chordPool({ root: 4, tones: [4, 11] }, null)).toEqual([4, 11])
  })

  it('signale les maintiens injouables et la boucle trop courte', () => {
    const s = song([
      { id: 1, tick: 0, stringIndex: 1, fret: 1, holdTicks: SONG_PPQ * 2 }, // La♯ tenu
      { id: 2, tick: SONG_PPQ, stringIndex: 0, fret: 5, holdTicks: SONG_PPQ }, // La, chevauche
      { id: 3, tick: SONG_PPQ * 4, stringIndex: 2, fret: 2, holdTicks: SONG_PPQ * 2 }, // Mi tenu
      { id: 4, tick: SONG_PPQ * 5, stringIndex: 0, fret: 12 }, // Mi : sa touche
    ])
    const issues = songIssues(s)
    const errors = issues.filter((i) => i.level === 'error')
    expect(errors.map((e) => e.tick)).toEqual([0, SONG_PPQ, SONG_PPQ * 5])
    expect(issues.some((i) => i.level === 'info' && i.tick === null)).toBe(true)
  })
})
