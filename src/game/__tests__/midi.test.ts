import { describe, expect, it } from 'vitest'

import { midiNoteToPc, midiOctave, parseMidiMessage, parseMidiSettings } from '@/game/input/midi'

describe('clavier MIDI', () => {
  it('décode note on et note off sur tous les canaux', () => {
    expect(parseMidiMessage([0x90, 60, 100])).toEqual({ type: 'on', note: 60, velocity: 100 })
    expect(parseMidiMessage([0x9f, 61, 1])).toEqual({ type: 'on', note: 61, velocity: 1 })
    expect(parseMidiMessage([0x80, 60, 64])).toEqual({ type: 'off', note: 60, velocity: 64 })
    // Note on de vélocité nulle : un relâchement.
    expect(parseMidiMessage([0x93, 60, 0])).toEqual({ type: 'off', note: 60, velocity: 0 })
  })

  it('ignore les autres messages', () => {
    expect(parseMidiMessage([0xb0, 64, 127])).toBeNull() // pédale
    expect(parseMidiMessage([0xf8])).toBeNull() // horloge
    expect(parseMidiMessage(null)).toBeNull()
  })

  it('ramène chaque note à sa classe de hauteur, toute octave confondue', () => {
    expect([60, 48, 72, 61, 59, 21, 108].map(midiNoteToPc)).toEqual([0, 0, 0, 1, 11, 9, 0])
    expect(midiOctave(60)).toBe(4)
    expect(midiOctave(21)).toBe(0)
  })

  it('relit les réglages stockés', () => {
    expect(parseMidiSettings(null)).toEqual({ enabled: false, deviceId: 'all' })
    expect(parseMidiSettings('{"enabled":true,"deviceId":"abc"}')).toEqual({
      enabled: true,
      deviceId: 'abc',
    })
    expect(parseMidiSettings('{"enabled":"oui"}')).toEqual({ enabled: false, deviceId: 'all' })
  })
})
