import { naturalDecayS, renderPluck } from './pluck'
import { readSoundSettings, subscribeSoundSettings } from './store'

/*
 * Moteur audio du jeu (Web Audio). Le contexte ne naît qu'au premier geste du
 * joueur (clic, touche) : les navigateurs refusent de jouer un son avant. Les
 * notes sont celles d'une guitare électrique étouffée (échantillons FluidR3 GM,
 * `public/sounds/guitar-muted/`), chargées au déblocage ; tant qu'elles ne sont
 * pas là, une corde synthétisée les remplace. Toutes passent par la même
 * chaîne : saturation facultative, léger dédoublement stéréo, réverbération,
 * limiteur. Une nappe discrète peut tenir l'accord en cours.
 *
 * Une corde ne joue qu'une note à la fois : une nouvelle note sur la même corde
 * étouffe la précédente, les autres cordes continuent de résonner.
 */

/** Réglages de la chaîne d'ampli (voir `buildAmp`). */
export const AMP = {
  /** Saturation (coupe-bas, drive, médiums, baffle) : coupée pour la guitare étouffée, déjà prête à l'emploi. */
  saturate: false,
  /** Coupe les graves boueux avant la saturation (Hz). */
  tightHz: 90,
  /** Gain d'entrée de la saturation : 1 net, 6 et plus saturé. */
  drive: 3.2,
  /** Bosse de médiums après saturation (Hz, dB) : la guitare passe devant. */
  mid: { hz: 850, gainDb: 3, q: 0.9 },
  /** Baffle : coupe-haut qui ôte le grésillement de la saturation (Hz). */
  cabHz: 4800,
  /** Dédoublement stéréo : écart (ms) et ouverture (−1 à 1). */
  doubler: { delayMs: 14, spread: 0.35 },
  /** Réverbération : durée (s) et part envoyée. */
  reverb: { seconds: 2, wet: 0.14 },
  /** Niveau de sortie de l'ampli, avant le volume du joueur. */
  output: 1.6,
} as const

/** Nappe : accord tenu, sombre et discret, sous les notes. */
export const PAD = {
  /** Niveau de chaque voix (une par note de l'accord, deux oscillateurs chacune). */
  level: 0.022,
  /** Coupe-haut (Hz) : la nappe reste dans l'ombre. */
  cutoffHz: 750,
  /** Désaccord des deux oscillateurs d'une voix (cents). */
  detuneCents: 7,
  /** Montée et extinction (s). */
  attackS: 1.4,
  releaseS: 1.6,
  /** Tessiture : la fondamentale grave, les autres notes au-dessus (MIDI). */
  bassFrom: 40,
  voicesFrom: 52,
} as const

/** Échantillons de la guitare étouffée : un fichier par note (MIDI), du Mi grave au Mi aigu en case 12. */
const SAMPLES = { from: 40, to: 76, url: (midi: number) => `/sounds/guitar-muted/${midi}.mp3` }

/** Durée rendue d'une note (s) ; au-delà, elle s'éteint d'elle-même. */
const NOTE_SECONDS = 2.6
/** Fondu d'une corde étouffée par la note suivante (s). */
const CHOKE_S = 0.04

interface PadVoice {
  oscillators: OscillatorNode[]
  gain: GainNode
}

export interface Engine {
  context: AudioContext
  input: GainNode
  padBus: GainNode
  master: GainNode
  notes: Map<string, AudioBuffer>
  samples: Map<number, AudioBuffer>
  strings: Map<number, { source: AudioBufferSourceNode; gain: GainNode }>
  pad: { key: string; voices: PadVoice[] } | null
  /** Fondamentale de l'accord tenu par la nappe : les effets s'y accordent. */
  root: number | null
  noise: AudioBuffer | null
}

let engine: Engine | null = null

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } }

function createEngine(): Engine | null {
  const Context =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Context) return null
  // iPhone : sans cela, le bouton silencieux coupe tout son Web Audio.
  const session = (navigator as AudioSessionNavigator).audioSession
  if (session) {
    try {
      session.type = 'playback'
    } catch {
      /* navigateur sans réglage de session */
    }
  }
  const context = new Context({ latencyHint: 'interactive' })
  const master = context.createGain()
  master.connect(context.destination)
  const input = buildAmp(context, master)
  const padBus = buildPadBus(context, input)
  const created: Engine = {
    context,
    input,
    padBus,
    master,
    notes: new Map(),
    samples: new Map(),
    strings: new Map(),
    pad: null,
    root: null,
    noise: null,
  }
  applyVolume(created)
  subscribeSoundSettings(() => applyVolume(created))
  void loadSamples(created)
  return created
}

/** Charge les échantillons de la guitare étouffée ; ceux qui manquent restent synthétisés. */
async function loadSamples(target: Engine) {
  if (typeof fetch === 'undefined') return
  const notes = Array.from({ length: SAMPLES.to - SAMPLES.from + 1 }, (_, i) => SAMPLES.from + i)
  await Promise.all(
    notes.map(async (midi) => {
      try {
        const response = await fetch(SAMPLES.url(midi))
        if (!response.ok) return
        const buffer = await target.context.decodeAudioData(await response.arrayBuffer())
        target.samples.set(midi, buffer)
      } catch {
        /* échantillon indisponible : la corde synthétisée le remplace */
      }
    }),
  )
}

/** Bus de la nappe : coupe-haut, puis la même réverbération que les notes. */
function buildPadBus(context: BaseAudioContext, destination: AudioNode): GainNode {
  const bus = context.createGain()
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = PAD.cutoffHz
  filter.Q.value = 0.5
  bus.connect(filter).connect(destination)
  return bus
}

function applyVolume(target: Engine) {
  const { enabled, volume } = readSoundSettings()
  // Courbe perçue : le curseur suit l'oreille plutôt que l'amplitude.
  const level = enabled ? volume * volume : 0
  target.master.gain.setTargetAtTime(level, target.context.currentTime, 0.02)
}

/** Chaîne d'ampli : rend l'entrée où brancher les notes. */
export function buildAmp(context: BaseAudioContext, out: AudioNode): GainNode {
  // Limiteur en bout de chaîne : six cordes qui résonnent ensemble ne saturent pas la sortie.
  const destination = context.createDynamicsCompressor()
  destination.threshold.value = -8
  destination.knee.value = 6
  destination.ratio.value = 12
  destination.attack.value = 0.003
  destination.release.value = 0.25
  destination.connect(out)
  const input = context.createGain()
  const tight = context.createBiquadFilter()
  tight.type = 'highpass'
  tight.frequency.value = AMP.tightHz
  const drive = context.createGain()
  drive.gain.value = AMP.drive
  const shaper = context.createWaveShaper()
  shaper.curve = saturationCurve()
  shaper.oversample = '4x'
  const mid = context.createBiquadFilter()
  mid.type = 'peaking'
  mid.frequency.value = AMP.mid.hz
  mid.gain.value = AMP.mid.gainDb
  mid.Q.value = AMP.mid.q
  const cab = context.createBiquadFilter()
  cab.type = 'lowpass'
  cab.frequency.value = AMP.cabHz
  cab.Q.value = 0.7
  const output = context.createGain()
  output.gain.value = AMP.output
  if (AMP.saturate)
    input.connect(tight).connect(drive).connect(shaper).connect(mid).connect(cab).connect(output)
  else input.connect(output)

  // Dédoublement : la même prise, légèrement décalée, de l'autre côté.
  const left = context.createStereoPanner()
  left.pan.value = -AMP.doubler.spread
  const right = context.createStereoPanner()
  right.pan.value = AMP.doubler.spread
  const late = context.createDelay(0.05)
  late.delayTime.value = AMP.doubler.delayMs / 1000
  output.connect(left).connect(destination)
  output.connect(late).connect(right).connect(destination)

  const reverb = context.createConvolver()
  reverb.buffer = reverbImpulse(context, AMP.reverb.seconds)
  const wet = context.createGain()
  wet.gain.value = AMP.reverb.wet
  output.connect(reverb).connect(wet).connect(destination)
  return input
}

/** Saturation douce, symétrique (tangente hyperbolique normalisée). */
export function saturationCurve(amount = 1.5): Float32Array<ArrayBuffer> {
  const size = 2048
  const curve = new Float32Array(size)
  const norm = Math.tanh(amount)
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1
    curve[i] = Math.tanh(amount * x) / norm
  }
  return curve
}

/** Réponse impulsionnelle d'une salle : bruit stéréo qui décroît et s'assombrit. */
function reverbImpulse(context: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.round(seconds * context.sampleRate)
  const buffer = context.createBuffer(2, length, context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    let smooth = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      smooth = 0.6 * smooth + 0.4 * (Math.random() * 2 - 1)
      data[i] = smooth * (1 - t) ** 3
    }
  }
  return buffer
}

/**
 * Débloque le son : à appeler depuis un geste du joueur. Sans effet si le son
 * est déjà prêt ; rend `null` là où le navigateur n'a pas de Web Audio.
 */
export function unlockAudio(): AudioContext | null {
  if (typeof window === 'undefined') return null
  engine ??= createEngine()
  if (engine && engine.context.state !== 'running') void engine.context.resume().catch(() => {})
  return engine?.context ?? null
}

/** Débloque le son au premier geste du joueur, où qu'il ait lieu. */
export function installAudioUnlock(): () => void {
  const events = ['pointerdown', 'keydown', 'touchend'] as const
  const unlock = () => {
    const context = unlockAudio()
    if (!context || context.state === 'running') remove()
  }
  const remove = () => events.forEach((type) => window.removeEventListener(type, unlock, true))
  events.forEach((type) => window.addEventListener(type, unlock, true))
  return remove
}

function noteBuffer(target: Engine, key: string, render: () => Float32Array): AudioBuffer {
  const cached = target.notes.get(key)
  if (cached) return cached
  const data = render()
  const buffer = target.context.createBuffer(1, data.length, target.context.sampleRate)
  buffer.getChannelData(0).set(data)
  target.notes.set(key, buffer)
  return buffer
}

/** Le moteur, s'il est débloqué et que le son est actif. */
export function readyEngine(): Engine | null {
  return ready()
}

/** Bruit blanc d'une seconde, partagé par les effets. */
export function noiseBuffer(target: Engine): AudioBuffer {
  if (target.noise) return target.noise
  const { context } = target
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  target.noise = buffer
  return buffer
}

function ready(): Engine | null {
  if (!engine || engine.context.state !== 'running') return null
  if (!readSoundSettings().enabled) return null
  return engine
}

function startOnString(target: Engine, stringIndex: number, buffer: AudioBuffer, level: number) {
  const { context, strings } = target
  const at = context.currentTime
  const previous = strings.get(stringIndex)
  if (previous) {
    previous.gain.gain.setTargetAtTime(0, at, CHOKE_S / 3)
    previous.source.stop(at + CHOKE_S * 2)
  }
  const source = context.createBufferSource()
  source.buffer = buffer
  // Un rien d'humain : ni deux attaques de même force, ni tout à fait au cent près.
  source.playbackRate.value = 1 + (Math.random() - 0.5) * 0.002
  const gain = context.createGain()
  gain.gain.value = level * (0.88 + Math.random() * 0.12)
  source.connect(gain).connect(target.input)
  source.start(at)
  const voice = { source, gain }
  strings.set(stringIndex, voice)
  source.onended = () => {
    if (strings.get(stringIndex) === voice) strings.delete(stringIndex)
    gain.disconnect()
  }
}

/** Fait sonner une case : la vraie hauteur, sur sa corde. */
export function playNote(midi: number, stringIndex: number) {
  const target = ready()
  if (!target) return
  const sample = target.samples.get(midi)
  if (sample) {
    startOnString(target, stringIndex, sample, 1)
    return
  }
  const buffer = noteBuffer(target, `note:${midi}`, () =>
    renderPluck({
      midi,
      sampleRate: target.context.sampleRate,
      durationS: NOTE_SECONDS,
      decayS: naturalDecayS(midi),
      brightness: 0.85,
      pickPosition: 0.18,
    }),
  )
  startOnString(target, stringIndex, buffer, 1)
}

/** Note fausse : la corde étouffée par la paume, un « tchk » bref et sourd. */
export function playMuted(midi: number, stringIndex: number) {
  const target = ready()
  if (!target) return
  const buffer = noteBuffer(target, `muted:${midi}`, () =>
    renderPluck({
      midi,
      sampleRate: target.context.sampleRate,
      durationS: 0.18,
      decayS: 0.07,
      brightness: 0.35,
      pickPosition: 0.3,
    }),
  )
  startOnString(target, stringIndex, buffer, 0.7)
}

/**
 * Nappe : tient l'accord donné (classes de hauteur, fondamentale d'abord), en
 * fondu enchaîné avec le précédent ; `null` l'éteint. Sans effet si l'accord
 * ne change pas.
 */
export function setPad(chord: { root: number; tones: readonly number[] } | null) {
  const target = engine
  if (!target || target.context.state !== 'running') return
  const key = chord ? `${chord.root}:${chord.tones.join(',')}` : ''
  if (chord) target.root = chord.root
  if ((target.pad?.key ?? '') === key) return
  const { context } = target
  const at = context.currentTime
  if (target.pad) {
    for (const voice of target.pad.voices) {
      voice.gain.gain.cancelScheduledValues(at)
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, at)
      voice.gain.gain.linearRampToValueAtTime(0, at + PAD.releaseS)
      voice.oscillators.forEach((osc) => osc.stop(at + PAD.releaseS + 0.05))
    }
    target.pad = null
  }
  if (!chord || !readSoundSettings().enabled) return
  const voices = padVoicing(chord).map((midi) => {
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(PAD.level, at + PAD.attackS)
    gain.connect(target.padBus)
    const hz = 440 * 2 ** ((midi - 69) / 12)
    const oscillators = [-1, 1].map((side) => {
      const osc = context.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = hz
      osc.detune.value = side * PAD.detuneCents
      osc.connect(gain)
      osc.start(at)
      return osc
    })
    oscillators[0].onended = () => gain.disconnect()
    return { oscillators, gain }
  })
  target.pad = { key, voices }
}

/** Hauteurs de la nappe : la fondamentale au grave, les autres notes resserrées au-dessus. */
export function padVoicing(chord: { root: number; tones: readonly number[] }): number[] {
  const above = (pc: number, from: number) => from + ((((pc - from) % 12) + 12) % 12)
  const bass = above(chord.root, PAD.bassFrom)
  const upper = chord.tones
    .filter((pc) => pc !== chord.root)
    .map((pc) => above(pc, PAD.voicesFrom))
    .sort((a, b) => a - b)
  return [bass, ...upper]
}
