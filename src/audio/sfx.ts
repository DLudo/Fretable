import { noiseBuffer, readyEngine, saturationCurve, type Engine } from './engine'

/*
 * Effets sonores des temps forts : allumage du combo, combo enflammé, coup
 * critique. Tout est synthétisé (Web Audio), sans fichier, et s'accorde sur la
 * fondamentale de l'accord que tient la nappe (Mi à défaut), pour sonner avec
 * la musique plutôt que par-dessus.
 */

/** Réglages des effets (niveaux relatifs, avant le volume du joueur). */
export const SFX = {
  combo: { riserS: 0.26, riser: 0.2, stab: 0.15, thump: 0.35 },
  fire: { boom: 0.45, chug: 0.16, crash: 0.16 },
  critical: { ting: 0.11, blip: 0.06 },
} as const

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Hauteur MIDI de la fondamentale `root` (classe de hauteur), au-dessus de `from`. */
const above = (root: number, from: number) => from + ((((root - from) % 12) + 12) % 12)

/** Enveloppe percussive : montée brève, puis décroissance exponentielle. */
function envelope(target: Engine, at: number, peak: number, decayS: number, attackS = 0.004) {
  const gain = target.context.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + attackS)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attackS + decayS)
  return gain
}

/** Accord de puissance saturé (fondamentale, quinte, octave), comme une guitare rythmique. */
function powerChord(
  target: Engine,
  at: number,
  rootMidi: number,
  level: number,
  decayS: number,
  drive = 4,
) {
  const { context } = target
  const shaper = context.createWaveShaper()
  shaper.curve = saturationCurve(drive)
  shaper.oversample = '4x'
  const tone = context.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 3200
  const out = envelope(target, at, level, decayS)
  shaper.connect(tone).connect(out).connect(target.input)
  const stopAt = at + decayS + 0.1
  for (const interval of [0, 7, 12]) {
    for (const cents of [-8, 8]) {
      const osc = context.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = hz(rootMidi + interval)
      osc.detune.value = cents
      const voice = context.createGain()
      voice.gain.value = 0.35
      osc.connect(voice).connect(shaper)
      osc.start(at)
      osc.stop(stopAt)
    }
  }
  if (typeof window !== 'undefined')
    window.setTimeout(() => out.disconnect(), (stopAt - context.currentTime + 0.2) * 1000)
}

/** Grosse caisse : un sinus qui plonge. */
function thump(
  target: Engine,
  at: number,
  level: number,
  fromHz: number,
  toHz: number,
  decayS: number,
) {
  const { context } = target
  const osc = context.createOscillator()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(fromHz, at)
  osc.frequency.exponentialRampToValueAtTime(toHz, at + decayS * 0.6)
  const out = envelope(target, at, level, decayS, 0.002)
  osc.connect(out).connect(target.input)
  osc.start(at)
  osc.stop(at + decayS + 0.05)
}

/** Bruit filtré : souffle montant (`sweep`) ou cymbale (passe-haut). */
function noise(
  target: Engine,
  at: number,
  level: number,
  durationS: number,
  filter: { type: BiquadFilterType; from: number; to?: number; q?: number },
  attackS = 0.004,
) {
  const { context } = target
  const source = context.createBufferSource()
  source.buffer = noiseBuffer(target)
  source.loop = true
  const shape = context.createBiquadFilter()
  shape.type = filter.type
  shape.Q.value = filter.q ?? 0.7
  shape.frequency.setValueAtTime(filter.from, at)
  if (filter.to) shape.frequency.exponentialRampToValueAtTime(filter.to, at + durationS)
  const out = envelope(target, at, level, durationS, attackS)
  source.connect(shape).connect(out).connect(target.input)
  source.start(at)
  source.stop(at + attackS + durationS + 0.05)
}

const rootOf = (target: Engine) => target.root ?? 4

/**
 * Le combo s'allume : un souffle qui monte, puis un accord saturé claque sur
 * un coup de grosse caisse.
 */
export function playComboStart(target: Engine | null = readyEngine()) {
  if (!target) return
  const { riserS, riser, stab, thump: kick } = SFX.combo
  const at = target.context.currentTime + 0.01
  noise(target, at, riser, riserS, { type: 'bandpass', from: 500, to: 7000, q: 1.8 }, riserS * 0.8)
  const hit = at + riserS
  thump(target, hit, kick, 160, 50, 0.22)
  powerChord(target, hit, above(rootOf(target), 52), stab, 0.5)
  noise(target, hit, stab * 0.6, 0.35, { type: 'highpass', from: 6000 })
}

/**
 * Le combo s'enflamme : grosse caisse profonde, deux coups étouffés puis
 * l'accord grave qui sonne, sous une cymbale.
 */
export function playComboFire(target: Engine | null = readyEngine()) {
  if (!target) return
  const { boom, chug, crash } = SFX.fire
  const at = target.context.currentTime + 0.01
  const root = above(rootOf(target), 40)
  thump(target, at, boom, 120, 32, 0.9)
  powerChord(target, at, root, chug, 0.09, 7)
  powerChord(target, at + 0.12, root, chug, 0.09, 7)
  powerChord(target, at + 0.24, root, chug * 1.1, 1.1, 7)
  thump(target, at + 0.24, boom * 0.6, 140, 40, 0.4)
  noise(target, at + 0.24, crash, 1.3, { type: 'highpass', from: 4500 })
}

/**
 * Coup critique : un tintement clair, accordé sur l'accord en cours, précédé
 * d'un éclat qui monte. Bref, pour rester plaisant quand il revient souvent.
 */
export function playCritical(target: Engine | null = readyEngine()) {
  if (!target) return
  const { context } = target
  const { ting, blip } = SFX.critical
  const at = context.currentTime + 0.02
  const blipOsc = context.createOscillator()
  blipOsc.type = 'triangle'
  blipOsc.frequency.setValueAtTime(1400, at)
  blipOsc.frequency.exponentialRampToValueAtTime(2800, at + 0.06)
  const blipOut = envelope(target, at, blip, 0.08, 0.002)
  blipOsc.connect(blipOut).connect(target.input)
  blipOsc.start(at)
  blipOsc.stop(at + 0.12)
  const bell = above(rootOf(target), 84)
  ;[0, 7, 12].forEach((interval, i) => {
    const osc = context.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = hz(bell + interval)
    const out = envelope(target, at + 0.04, ting / (i + 1), 0.45 - i * 0.1, 0.003)
    osc.connect(out).connect(target.input)
    osc.start(at + 0.04)
    osc.stop(at + 0.6)
  })
}

/** Effet à jouer quand le palier du combo passe de `from` à `to` : aucun s'il s'éteint ou ne change pas. */
export function comboSound(
  from: 'combo' | 'fire' | null,
  to: 'combo' | 'fire' | null,
): 'start' | 'fire' | null {
  if (to === from || to === null) return null
  if (to === 'fire') return 'fire'
  return from === null ? 'start' : null
}
