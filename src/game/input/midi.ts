import { useSyncExternalStore } from 'react'

import type { PitchClass } from '@/game/music/notes'

/*
 * Clavier MIDI (Web MIDI API). Le jeu raisonne en classes de hauteur : toute
 * touche du clavier MIDI joue sa note, quelle que soit son octave (un Do grave
 * comme un Do aigu répond « Do »).
 */

export interface MidiSettings {
  /** Le joueur a activé le clavier MIDI. */
  enabled: boolean
  /** Périphérique écouté (`id` de l'entrée MIDI), ou `all` pour tous. */
  deviceId: string
}

export const DEFAULT_MIDI_SETTINGS: MidiSettings = { enabled: false, deviceId: 'all' }

export function parseMidiSettings(raw: string | null): MidiSettings {
  if (!raw) return DEFAULT_MIDI_SETTINGS
  try {
    const data = JSON.parse(raw) as Partial<Record<keyof MidiSettings, unknown>> | null
    return {
      enabled: data?.enabled === true,
      deviceId: typeof data?.deviceId === 'string' && data.deviceId ? data.deviceId : 'all',
    }
  } catch {
    return DEFAULT_MIDI_SETTINGS
  }
}

export type MidiMessage = { type: 'on' | 'off'; note: number; velocity: number }

/**
 * Décode un message MIDI : « note on » (0x9n, vélocité > 0) et « note off »
 * (0x8n, ou 0x9n de vélocité nulle), sur tous les canaux. Le reste (pédale,
 * molettes, horloge…) est ignoré.
 */
export function parseMidiMessage(data: ArrayLike<number> | null | undefined): MidiMessage | null {
  if (!data || data.length < 3) return null
  const status = data[0] & 0xf0
  const note = data[1] & 0x7f
  const velocity = data[2] & 0x7f
  if (status === 0x90 && velocity > 0) return { type: 'on', note, velocity }
  if (status === 0x80 || status === 0x90) return { type: 'off', note, velocity }
  return null
}

/** Classe de hauteur d'une note MIDI (60 = Do central). */
export const midiNoteToPc = (note: number): PitchClass => (((note % 12) + 12) % 12) as PitchClass

/** Octave d'une note MIDI, en notation scientifique (60 = Do4). */
export const midiOctave = (note: number): number => Math.floor(note / 12) - 1

/* ------------------------------------------------------------------------ */
/* Accès au MIDI du navigateur, partagé par tout le jeu.                    */
/* ------------------------------------------------------------------------ */

export type MidiStatus = 'unsupported' | 'idle' | 'pending' | 'denied' | 'ready'

export interface MidiDevice {
  id: string
  name: string
  manufacturer: string
  connected: boolean
}

export interface MidiSnapshot {
  status: MidiStatus
  devices: readonly MidiDevice[]
  /** Dernière note reçue (retour visuel des réglages). */
  last: { note: number; device: string; at: number } | null
}

export interface MidiNoteEvent extends MidiMessage {
  deviceId: string
}

const supported = () => typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator

let snapshot: MidiSnapshot = {
  status: supported() ? 'idle' : 'unsupported',
  devices: [],
  last: null,
}
let access: MIDIAccess | null = null
const listeners = new Set<() => void>()
const noteListeners = new Set<(event: MidiNoteEvent) => void>()

const publish = (patch: Partial<MidiSnapshot>) => {
  snapshot = { ...snapshot, ...patch }
  listeners.forEach((listener) => listener())
}

function onMessage(this: MIDIInput, event: MIDIMessageEvent) {
  const message = parseMidiMessage(event.data)
  if (!message) return
  const note: MidiNoteEvent = { ...message, deviceId: this.id }
  if (message.type === 'on')
    publish({ last: { note: message.note, device: this.id, at: Date.now() } })
  noteListeners.forEach((listener) => listener(note))
}

function syncInputs() {
  if (!access) return
  const devices: MidiDevice[] = []
  access.inputs.forEach((input) => {
    // Réattacher à chaque changement : un périphérique rebranché est un nouvel objet.
    input.onmidimessage = onMessage
    devices.push({
      id: input.id,
      name: input.name || 'Périphérique MIDI',
      manufacturer: input.manufacturer ?? '',
      connected: input.state === 'connected',
    })
  })
  publish({ devices })
}

/**
 * Demande l'accès au MIDI (une seule fois ; le navigateur peut afficher une
 * autorisation). Sans prise en charge, ou refusé, l'état le dit.
 */
export async function requestMidi(): Promise<MidiStatus> {
  if (!supported()) return 'unsupported'
  if (snapshot.status === 'ready' || snapshot.status === 'pending') return snapshot.status
  publish({ status: 'pending' })
  try {
    access = await navigator.requestMIDIAccess({ sysex: false })
    access.onstatechange = syncInputs
    syncInputs()
    publish({ status: 'ready' })
  } catch {
    publish({ status: 'denied' })
  }
  return snapshot.status
}

/** Écoute les notes reçues de tous les périphériques. */
export function onMidiNote(listener: (event: MidiNoteEvent) => void): () => void {
  noteListeners.add(listener)
  return () => noteListeners.delete(listener)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const read = () => snapshot

/** État de l'accès MIDI : prise en charge, autorisation, périphériques, dernière note. */
export function useMidi(): MidiSnapshot {
  return useSyncExternalStore(subscribe, read, read)
}
