import { describe, expect, it } from 'vitest'

import { seededRandom } from '@/lib/random'
import { midiToHz, naturalDecayS, renderPluck } from '../pluck'
import { parseSoundSettings } from '../settings'

const SR = 48000

/** Fréquence fondamentale estimée par autocorrélation (période la plus semblable). */
function estimateHz(data: Float32Array, expectedHz: number): number {
  const start = Math.round(0.1 * SR)
  const span = Math.round(0.1 * SR)
  const expected = SR / expectedHz
  let best = 0
  let bestLag = 0
  for (let lag = Math.floor(expected * 0.8); lag <= Math.ceil(expected * 1.2); lag++) {
    let sum = 0
    for (let i = start; i < start + span; i++) sum += data[i] * data[i + lag]
    if (sum > best) {
      best = sum
      bestLag = lag
    }
  }
  // Interpolation parabolique autour du meilleur décalage.
  const at = (lag: number) => {
    let sum = 0
    for (let i = start; i < start + span; i++) sum += data[i] * data[i + lag]
    return sum
  }
  const [a, b, c] = [at(bestLag - 1), at(bestLag), at(bestLag + 1)]
  const shift = (a - c) / (2 * (a - 2 * b + c))
  return SR / (bestLag + shift)
}

const cents = (hz: number, ref: number) => 1200 * Math.log2(hz / ref)

const render = (midi: number) =>
  renderPluck({
    midi,
    sampleRate: SR,
    durationS: 0.5,
    decayS: naturalDecayS(midi),
    brightness: 0.85,
    pickPosition: 0.18,
    random: seededRandom(7),
  })

describe('corde pincée', () => {
  it.each([40, 52, 64, 76])('sonne juste (MIDI %i, à 5 cents près)', (midi) => {
    const hz = estimateHz(render(midi), midiToHz(midi))
    expect(Math.abs(cents(hz, midiToHz(midi)))).toBeLessThan(5)
  })

  it('reste dans [−1, 1], sans valeur aberrante', () => {
    const data = render(60)
    expect(data.every((x) => Number.isFinite(x) && Math.abs(x) <= 1)).toBe(true)
  })

  it("s'éteint : la fin est bien plus faible que l'attaque", () => {
    const data = renderPluck({
      midi: 55,
      sampleRate: SR,
      durationS: 1,
      decayS: 0.3,
      brightness: 0.8,
      pickPosition: 0.2,
      random: seededRandom(3),
    })
    const rms = (from: number, to: number) =>
      Math.sqrt(data.slice(from, to).reduce((sum, x) => sum + x * x, 0) / (to - from))
    expect(rms(0.7 * SR, 0.8 * SR)).toBeLessThan(rms(0, 0.1 * SR) / 100)
  })

  it('les graves tiennent plus longtemps que les aigus', () => {
    expect(naturalDecayS(40)).toBeGreaterThan(naturalDecayS(76))
  })
})

describe('réglages du son', () => {
  it('active le son par défaut', () => {
    expect(parseSoundSettings(null)).toEqual({ enabled: true, volume: 0.8 })
  })

  it('relit et borne les réglages', () => {
    expect(parseSoundSettings('{"enabled":false,"volume":3}')).toEqual({
      enabled: false,
      volume: 1,
    })
    expect(parseSoundSettings('n’importe quoi')).toEqual({ enabled: true, volume: 0.8 })
  })
})

describe('effets du combo', () => {
  it("s'allume, s'enflamme, et se tait quand il s'éteint", async () => {
    const { comboSound } = await import('../sfx')
    expect(comboSound(null, 'combo')).toBe('start')
    expect(comboSound('combo', 'fire')).toBe('fire')
    expect(comboSound(null, 'fire')).toBe('fire')
    expect(comboSound('combo', 'combo')).toBeNull()
    expect(comboSound('fire', 'combo')).toBeNull()
    expect(comboSound('combo', null)).toBeNull()
  })
})
