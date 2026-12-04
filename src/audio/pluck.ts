/*
 * Corde pincée synthétisée (Karplus-Strong étendu), sans échantillon : un
 * souffle de bruit, filtré selon le médiator, circule dans une ligne à retard
 * accordée sur la note et s'y amortit comme une corde. Le rendu est un simple
 * tableau d'échantillons, sans Web Audio, pour être testé tel quel.
 */

export interface PluckOptions {
  /** Hauteur MIDI (Mi grave standard = 40). */
  midi: number
  sampleRate: number
  /** Durée rendue (s). */
  durationS: number
  /** Temps (s) pour que la corde perde 60 dB. */
  decayS: number
  /** Éclat de l'attaque, de 0 (pouce, sourd) à 1 (médiator, brillant). */
  brightness: number
  /** Point d'attaque sur la corde, de 0 (chevalet) à 0,5 (milieu). */
  pickPosition: number
  /** Hasard du souffle d'attaque (tests : déterministe). */
  random?: () => number
}

export const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Temps d'extinction d'une corde de guitare électrique : les graves tiennent plus longtemps. */
export function naturalDecayS(midi: number): number {
  return Math.min(5, Math.max(1.4, 5 - (midi - 40) * 0.07))
}

export function renderPluck(options: PluckOptions): Float32Array {
  const { midi, sampleRate, durationS, decayS, brightness, pickPosition } = options
  const random = options.random ?? Math.random
  const length = Math.max(1, Math.round(durationS * sampleRate))
  const out = new Float32Array(length)
  const period = sampleRate / midiToHz(midi)

  // Le filtre moyenneur retarde d'un demi-échantillon ; le passe-tout complète
  // la fraction, pour que même les notes aiguës sonnent juste.
  let delay = Math.floor(period - 0.5)
  let fraction = period - 0.5 - delay
  if (fraction < 0.1) {
    delay -= 1
    fraction += 1
  }
  delay = Math.max(2, delay)
  const allpass = (1 - fraction) / (1 + fraction)

  // Souffle d'attaque : bruit adouci (éclat), creusé au point d'attaque (peigne).
  const excitation = new Float32Array(delay)
  const smoothing = 1 - Math.min(1, Math.max(0.05, brightness))
  let lowpassed = 0
  for (let i = 0; i < delay; i++) {
    lowpassed = smoothing * lowpassed + (1 - smoothing) * (random() * 2 - 1)
    excitation[i] = lowpassed
  }
  const notch = Math.max(1, Math.round(pickPosition * delay))
  const shaped = new Float32Array(delay)
  let mean = 0
  for (let i = 0; i < delay; i++) {
    shaped[i] = excitation[i] - (i >= notch ? excitation[i - notch] : 0)
    mean += shaped[i]
  }
  mean /= delay
  for (let i = 0; i < delay; i++) shaped[i] -= mean

  // Perte par aller-retour, pour tomber de 60 dB en `decayS`.
  const loss = 10 ** (-3 / (Math.max(0.05, decayS) * (sampleRate / period)))
  const line = new Float32Array(delay)
  let index = 0
  let previous = 0
  let apIn = 0
  let apOut = 0
  for (let n = 0; n < length; n++) {
    const delayed = line[index]
    const averaged = 0.5 * (delayed + previous)
    previous = delayed
    const tuned = allpass * averaged + apIn - allpass * apOut
    apIn = averaged
    apOut = tuned
    const y = (n < delay ? shaped[n] : 0) + loss * tuned
    line[index] = y
    index = index + 1 === delay ? 0 : index + 1
    out[n] = y
  }

  // Normalisé, avec un court fondu en fin de rendu.
  let peak = 0
  for (let n = 0; n < length; n++) peak = Math.max(peak, Math.abs(out[n]))
  const gain = peak > 0 ? 0.9 / peak : 0
  const fade = Math.min(length, Math.round(0.05 * sampleRate))
  for (let n = 0; n < length; n++) {
    const tail = n >= length - fade ? (length - n) / fade : 1
    out[n] *= gain * tail
  }
  return out
}
