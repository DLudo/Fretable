import { saturationCurve } from '../engine'

/*
 * Instruments de la musique des challenges, rendus une fois pour toutes en
 * échantillons (sans fichier) : grosse caisse, caisse claire, charleston,
 * cymbale, et une guitare rythmique saturée, basse doublée, à chaque accord
 * du morceau (étouffée, accentuée, en trémolo). Jouer un échantillon ne coûte
 * presque rien, même en double pédale : rien ne se synthétise pendant le combat.
 */

const TAU = Math.PI * 2
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Bruit blanc reproductible : deux rendus identiques sonnent pareil. */
function noise(seed: number): () => number {
  let state = seed >>> 0 || 1
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return ((state >>> 0) / 0xffffffff) * 2 - 1
  }
}

/** Coefficient d'un filtre à un pôle de fréquence de coupure `cutoffHz`. */
const onePole = (cutoffHz: number, sampleRate: number) =>
  1 - Math.exp((-TAU * cutoffHz) / sampleRate)

/** Ramène le pic du rendu à `peak` (rien ne sature au mixage). */
function normalize(data: Float32Array, peak: number): Float32Array {
  let max = 0
  for (const value of data) max = Math.max(max, Math.abs(value))
  if (max > 0) for (let i = 0; i < data.length; i++) data[i] *= peak / max
  return data
}

/** Grosse caisse : un sinus qui plonge, sur un clic d'attaque. */
export function renderKick(sampleRate: number): Float32Array {
  const length = Math.round(sampleRate * 0.32)
  const data = new Float32Array(length)
  const rand = noise(7)
  let phase = 0
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate
    const freq = 46 + 120 * Math.exp(-t * 38)
    phase += (TAU * freq) / sampleRate
    const body = Math.sin(phase) * Math.exp(-t * 9)
    const click = rand() * Math.exp(-t * 400) * 0.35
    data[i] = Math.tanh(1.6 * (body + click))
  }
  return normalize(data, 0.95)
}

/** Caisse claire : un timbre bref sous un souffle filtré. */
export function renderSnare(sampleRate: number): Float32Array {
  const length = Math.round(sampleRate * 0.26)
  const data = new Float32Array(length)
  const rand = noise(11)
  const lp = onePole(6500, sampleRate)
  let previous = 0
  let smooth = 0
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate
    const raw = rand()
    // Passe-haut (différence) puis passe-bas : un souffle centré dans les médiums.
    smooth += lp * (raw - previous - smooth)
    previous = raw
    const tone = Math.sin(TAU * 190 * t) * Math.exp(-t * 22) * 0.6
    data[i] = tone + smooth * Math.exp(-t * 15) * 1.4
  }
  return normalize(data, 0.8)
}

/** Charleston (fermé, ou ouvert) ou cymbale : un souffle aigu qui s'éteint plus ou moins vite. */
export function renderMetal(sampleRate: number, kind: 'hat' | 'hatOpen' | 'crash'): Float32Array {
  const { seconds, decay, seed } = {
    hat: { seconds: 0.07, decay: 60, seed: 3 },
    hatOpen: { seconds: 0.32, decay: 10, seed: 5 },
    crash: { seconds: 1.9, decay: 2.1, seed: 9 },
  }[kind]
  const length = Math.round(sampleRate * seconds)
  const data = new Float32Array(length)
  const rand = noise(seed)
  let a = 0
  let b = 0
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate
    const raw = rand()
    // Double différence : un passe-haut raide, qui ne garde que le métal.
    const hp = raw - 2 * a + b
    b = a
    a = raw
    data[i] = hp * Math.exp(-t * decay) * Math.min(1, t * 2000)
  }
  return normalize(data, kind === 'crash' ? 0.55 : 0.5)
}

/** Jeu d'un accord à la guitare rythmique. */
export type ChordTouch = 'chug' | 'accent' | 'tremolo'

const TOUCH: Readonly<
  Record<
    ChordTouch,
    { seconds: number; decayS: number; cutoffHz: number; drive: number; intervals: number[] }
  >
> = {
  // Étouffé de la paume : bref, sourd, très saturé.
  chug: { seconds: 0.2, decayS: 0.07, cutoffHz: 1400, drive: 7, intervals: [0, 7, 12] },
  // Accentué : l'accord sonne, plus clair (la résonance est réglée par le groove).
  accent: { seconds: 1.8, decayS: 0.9, cutoffHz: 3000, drive: 5, intervals: [0, 7, 12] },
  // Trémolo : une attaque claire et brève, quinte et octave seulement.
  tremolo: { seconds: 0.14, decayS: 0.09, cutoffHz: 3600, drive: 4, intervals: [0, 7] },
}

/**
 * Accord de puissance (fondamentale, quinte, octave) d'une guitare saturée :
 * scies légèrement désaccordées, saturation, coupe-haut de baffle, et la basse
 * qui double la fondamentale à l'octave inférieure.
 */
export function renderChord(sampleRate: number, rootMidi: number, touch: ChordTouch): Float32Array {
  const spec = TOUCH[touch]
  const length = Math.round(sampleRate * spec.seconds)
  const data = new Float32Array(length)
  const curve = saturationCurve(spec.drive)
  const voices = spec.intervals.flatMap((interval) =>
    [-7, 7].map((cents) => ({ step: hz(rootMidi + interval) * 2 ** (cents / 1200), phase: 0 })),
  )
  voices.forEach((voice, i) => (voice.phase = (i * 0.37) % 1))
  const bass = hz(rootMidi - 12)
  const lp = onePole(spec.cutoffHz, sampleRate)
  const bassLp = onePole(280, sampleRate)
  let y1 = 0
  let y2 = 0
  let low = 0
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate
    let sum = 0
    for (const voice of voices) {
      voice.phase += voice.step / sampleRate
      voice.phase -= Math.floor(voice.phase)
      sum += voice.phase * 2 - 1
    }
    const x = sum / voices.length
    // Saturation par la même courbe que l'ampli des notes.
    const index = Math.min(
      curve.length - 1,
      Math.max(0, Math.round((x + 1) * 0.5 * (curve.length - 1))),
    )
    const driven = curve[index]
    y1 += lp * (driven - y1)
    y2 += lp * (y1 - y2)
    // Basse : une scie à l'octave grave, adoucie.
    const saw = ((bass * t) % 1) * 2 - 1
    low += bassLp * (saw - low)
    const attack = Math.min(1, t / 0.003)
    const env = attack * Math.exp(-t / spec.decayS)
    // Fin douce : aucun clic quand l'échantillon s'arrête.
    const tail = Math.min(1, (length - i) / (sampleRate * 0.01))
    data[i] = (y2 * 0.8 + low * 0.55) * env * tail
  }
  return normalize(data, 0.7)
}
