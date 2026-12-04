import { naturalDecayS, renderPluck } from './pluck'
import { readSoundSettings, subscribeSoundSettings } from './store'

/*
 * Moteur audio du jeu (Web Audio). Le contexte ne naît qu'au premier geste du
 * joueur (clic, touche) : les navigateurs refusent de jouer un son avant. Les
 * notes passent toutes par la même chaîne, celle d'une guitare branchée dans un
 * ampli : saturation douce, baffle, léger dédoublement stéréo, réverbération.
 *
 * Une corde ne joue qu'une note à la fois : une nouvelle note sur la même corde
 * étouffe la précédente, les autres cordes continuent de résonner.
 */

/** Réglages de la chaîne d'ampli (voir `buildAmp`). */
export const AMP = {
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
  reverb: { seconds: 2.2, wet: 0.2 },
  /** Niveau de sortie de l'ampli, avant le volume du joueur. */
  output: 0.55,
} as const

/** Durée rendue d'une note (s) ; au-delà, elle s'éteint d'elle-même. */
const NOTE_SECONDS = 2.6
/** Fondu d'une corde étouffée par la note suivante (s). */
const CHOKE_S = 0.04

interface Engine {
  context: AudioContext
  input: GainNode
  master: GainNode
  notes: Map<string, AudioBuffer>
  strings: Map<number, { source: AudioBufferSourceNode; gain: GainNode }>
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
  const created: Engine = { context, input, master, notes: new Map(), strings: new Map() }
  applyVolume(created)
  subscribeSoundSettings(() => applyVolume(created))
  return created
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
  input.connect(tight).connect(drive).connect(shaper).connect(mid).connect(cab).connect(output)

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
function saturationCurve(): Float32Array<ArrayBuffer> {
  const size = 2048
  const curve = new Float32Array(size)
  const norm = Math.tanh(1.5)
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1
    curve[i] = Math.tanh(1.5 * x) / norm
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
