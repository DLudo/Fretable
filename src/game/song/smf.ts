/*
 * Lecture d'un fichier MIDI standard (SMF, types 0, 1 et 2), sans dépendance.
 * L'éditeur de morceaux n'en retient que ce qui lui sert : notes de chaque
 * piste, tempos, signatures rythmiques, marqueurs (`LOOP_START`, `LOOP_END`,
 * sections) et textes (`KEY: E phrygian`). Le reste (contrôleurs, sysex…) est
 * lu pour avancer dans le fichier, puis ignoré.
 */

/** Note d'une piste : son départ et sa durée en ticks, sa hauteur MIDI (60 = Do4). */
export interface MidiFileNote {
  tick: number
  durationTicks: number
  midi: number
  velocity: number
  channel: number
}

export interface MidiFileTrack {
  /** Nom de la piste (méta-événement « Track Name »), vide sans lui. */
  name: string
  notes: MidiFileNote[]
}

/** Événement textuel daté : marqueur, texte, repère. */
export interface MidiFileText {
  tick: number
  text: string
}

export interface MidiFileData {
  format: number
  /** Résolution : ticks par noire. */
  ppq: number
  /** Changements de tempo, dans l'ordre (µs par noire) ; au moins un (120 BPM par défaut). */
  tempos: { tick: number; usPerQuarter: number }[]
  /** Signatures rythmiques, dans l'ordre ; au moins une (4/4 par défaut). */
  timeSignatures: { tick: number; numerator: number; denominator: number }[]
  /** Marqueurs (méta 0x06) : `LOOP_START`, `LOOP_END`, noms de sections. */
  markers: MidiFileText[]
  /** Textes (méta 0x01) et repères (méta 0x07) : `KEY: D minor`… */
  texts: MidiFileText[]
  tracks: MidiFileTrack[]
  /** Dernier tick du fichier (fin de la plus longue piste). */
  endTick: number
}

/** Tempo d'un fichier sans méta-événement de tempo : 120 BPM. */
export const DEFAULT_US_PER_QUARTER = 500_000

export class MidiFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MidiFileError'
  }
}

/** Tempo en battements par minute. */
export const bpmOf = (usPerQuarter: number): number => 60_000_000 / usPerQuarter

const decoder = new TextDecoder('utf-8')

/** Curseur de lecture sur les octets du fichier, bornes vérifiées. */
class Reader {
  private readonly bytes: Uint8Array
  private readonly end: number
  offset: number

  constructor(bytes: Uint8Array, end: number = bytes.length, offset = 0) {
    this.bytes = bytes
    this.end = end
    this.offset = offset
  }

  get done() {
    return this.offset >= this.end
  }

  private need(count: number) {
    if (this.offset + count > this.end) throw new MidiFileError('Fichier MIDI tronqué.')
  }

  u8(): number {
    this.need(1)
    return this.bytes[this.offset++]
  }

  peek(): number {
    this.need(1)
    return this.bytes[this.offset]
  }

  u16(): number {
    return (this.u8() << 8) | this.u8()
  }

  u32(): number {
    return ((this.u8() << 24) | (this.u8() << 16) | (this.u8() << 8) | this.u8()) >>> 0
  }

  /** Quantité de longueur variable (7 bits par octet, au plus 4 octets). */
  vlq(): number {
    let value = 0
    for (let i = 0; i < 4; i++) {
      const byte = this.u8()
      value = (value << 7) | (byte & 0x7f)
      if ((byte & 0x80) === 0) return value
    }
    throw new MidiFileError('Fichier MIDI illisible (longueur variable invalide).')
  }

  ascii(count: number): string {
    this.need(count)
    const text = String.fromCharCode(...this.bytes.subarray(this.offset, this.offset + count))
    this.offset += count
    return text
  }

  slice(count: number): Uint8Array {
    this.need(count)
    const part = this.bytes.subarray(this.offset, this.offset + count)
    this.offset += count
    return part
  }

  skip(count: number) {
    this.need(count)
    this.offset += count
  }
}

/** Octets de données de chaque message de canal, selon son statut (0x80 à 0xE0). */
const DATA_BYTES: Record<number, number> = {
  0x80: 2,
  0x90: 2,
  0xa0: 2,
  0xb0: 2,
  0xc0: 1,
  0xd0: 1,
  0xe0: 2,
}

interface TrackEvents {
  track: MidiFileTrack
  tempos: MidiFileData['tempos']
  timeSignatures: MidiFileData['timeSignatures']
  markers: MidiFileText[]
  texts: MidiFileText[]
  endTick: number
}

function readTrack(reader: Reader): TrackEvents {
  const notes: MidiFileNote[] = []
  const tempos: MidiFileData['tempos'] = []
  const timeSignatures: MidiFileData['timeSignatures'] = []
  const markers: MidiFileText[] = []
  const texts: MidiFileText[] = []
  let name = ''
  // Notes ouvertes, par canal et hauteur : la première ouverte est la première fermée.
  const open = new Map<string, { tick: number; velocity: number }[]>()
  const close = (channel: number, midi: number, tick: number) => {
    const pending = open.get(`${channel}:${midi}`)
    const start = pending?.shift()
    if (!start) return
    notes.push({
      tick: start.tick,
      durationTicks: Math.max(0, tick - start.tick),
      midi,
      velocity: start.velocity,
      channel,
    })
  }
  let tick = 0
  let running = 0
  while (!reader.done) {
    tick += reader.vlq()
    let status = reader.peek()
    if (status < 0x80) {
      // Statut courant : l'octet lu est déjà une donnée.
      if (running === 0) throw new MidiFileError('Fichier MIDI illisible (statut manquant).')
      status = running
    } else {
      reader.u8()
    }
    if (status === 0xff) {
      const type = reader.u8()
      const data = reader.slice(reader.vlq())
      if (type === 0x2f) break
      if (type === 0x51 && data.length >= 3) {
        const usPerQuarter = (data[0] << 16) | (data[1] << 8) | data[2]
        if (usPerQuarter > 0) tempos.push({ tick, usPerQuarter })
      } else if (type === 0x58 && data.length >= 2) {
        timeSignatures.push({ tick, numerator: data[0], denominator: 2 ** data[1] })
      } else if (type === 0x03 && !name) {
        name = decoder.decode(data).trim()
      } else if (type === 0x06) {
        markers.push({ tick, text: decoder.decode(data).trim() })
      } else if (type === 0x01 || type === 0x07) {
        texts.push({ tick, text: decoder.decode(data).trim() })
      }
      continue
    }
    if (status === 0xf0 || status === 0xf7) {
      // Sysex : sautée, et le statut courant s'annule.
      reader.skip(reader.vlq())
      running = 0
      continue
    }
    const kind = status & 0xf0
    const size = DATA_BYTES[kind]
    if (size === undefined) throw new MidiFileError('Fichier MIDI illisible (message inconnu).')
    running = status
    const channel = status & 0x0f
    const data1 = reader.u8() & 0x7f
    const data2 = size === 2 ? reader.u8() & 0x7f : 0
    if (kind === 0x90 && data2 > 0) {
      const key = `${channel}:${data1}`
      const pending = open.get(key) ?? []
      pending.push({ tick, velocity: data2 })
      open.set(key, pending)
    } else if (kind === 0x80 || kind === 0x90) {
      close(channel, data1, tick)
    }
  }
  // Notes jamais relâchées : elles durent jusqu'à la fin de la piste.
  for (const [key, pending] of open) {
    const [channel, midi] = key.split(':').map(Number)
    while (pending.length > 0) close(channel, midi, tick)
  }
  notes.sort((a, b) => a.tick - b.tick || a.midi - b.midi)
  return {
    track: { name, notes },
    tempos,
    timeSignatures,
    markers,
    texts,
    endTick: tick,
  }
}

/** Lit un fichier MIDI standard. Lève `MidiFileError` s'il est illisible. */
export function parseMidiFile(input: ArrayBuffer | Uint8Array): MidiFileData {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const reader = new Reader(bytes)
  if (bytes.length < 14 || reader.ascii(4) !== 'MThd') {
    throw new MidiFileError('Ce fichier n’est pas un fichier MIDI.')
  }
  const headerLength = reader.u32()
  const format = reader.u16()
  const trackCount = reader.u16()
  const division = reader.u16()
  reader.skip(Math.max(0, headerLength - 6))
  if (division & 0x8000) {
    throw new MidiFileError('Résolution SMPTE non prise en charge : exporte le MIDI en PPQ.')
  }
  if (division === 0) throw new MidiFileError('Fichier MIDI illisible (résolution nulle).')

  const tracks: MidiFileTrack[] = []
  const tempos: MidiFileData['tempos'] = []
  const timeSignatures: MidiFileData['timeSignatures'] = []
  const markers: MidiFileText[] = []
  const texts: MidiFileText[] = []
  let endTick = 0
  while (!reader.done && tracks.length < trackCount) {
    const type = reader.ascii(4)
    const length = reader.u32()
    if (type !== 'MTrk') {
      reader.skip(length)
      continue
    }
    const start = reader.offset
    const end = start + length
    if (end > bytes.length) throw new MidiFileError('Fichier MIDI tronqué.')
    const events = readTrack(new Reader(bytes, end, start))
    reader.offset = end
    tracks.push(events.track)
    tempos.push(...events.tempos)
    timeSignatures.push(...events.timeSignatures)
    markers.push(...events.markers)
    texts.push(...events.texts)
    endTick = Math.max(endTick, events.endTick)
  }
  if (tracks.length === 0) throw new MidiFileError('Ce fichier MIDI ne contient aucune piste.')
  const byTick = <T extends { tick: number }>(list: T[]) => list.sort((a, b) => a.tick - b.tick)
  return {
    format,
    ppq: division,
    tempos: tempos.length ? byTick(tempos) : [{ tick: 0, usPerQuarter: DEFAULT_US_PER_QUARTER }],
    timeSignatures: timeSignatures.length
      ? byTick(timeSignatures)
      : [{ tick: 0, numerator: 4, denominator: 4 }],
    markers: byTick(markers),
    texts: byTick(texts),
    tracks,
    endTick,
  }
}

/**
 * Instant (ms depuis le tick 0) d'un tick, selon la carte des tempos du
 * fichier : chaque segment s'écoule à son propre tempo.
 */
export function tickToMs(data: Pick<MidiFileData, 'ppq' | 'tempos'>, tick: number): number {
  let ms = 0
  let fromTick = 0
  let us = data.tempos[0]?.tick === 0 ? data.tempos[0].usPerQuarter : DEFAULT_US_PER_QUARTER
  for (const tempo of data.tempos) {
    if (tempo.tick >= tick) break
    if (tempo.tick > fromTick) {
      ms += ((tempo.tick - fromTick) * us) / data.ppq / 1000
      fromTick = tempo.tick
    }
    us = tempo.usPerQuarter
  }
  return ms + ((tick - fromTick) * us) / data.ppq / 1000
}
