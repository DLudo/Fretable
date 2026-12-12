import type { ChallengeSong } from '@/game/challenges/catalog'
import { readyEngine, unlockAudio, type Engine } from '../engine'
import { GROOVES, type Groove } from './grooves'
import { renderChord, renderKick, renderMetal, renderSnare, type ChordTouch } from './kit'
import { chordRoot, firstStepFrom, stepEvents, stepMsOf, type Instrument } from './sequence'

/*
 * Musique des challenges : un séquenceur Web Audio qui joue le groove du style
 * du morceau, à son tempo, sur ses accords. Les événements se programment sur
 * l'horloge audio, un peu en avance (`LOOKAHEAD_S`), à partir d'un instant
 * d'ancrage donné sur l'horloge de `performance.now()` : le premier temps de la
 * première mesure, celui où la première note du boss atteint sa cible. Une
 * seule musique joue à la fois.
 */

/** Réglages de la musique (niveaux relatifs, avant le volume du joueur). */
export const MUSIC = {
  /** Niveau du combat. */
  level: 0.5,
  /** Niveau de l'aperçu, à l'écran de sélection des challenges. */
  previewLevel: 0.32,
  /** Niveau de chaque voix. */
  mix: {
    kick: 0.95,
    snare: 0.7,
    hat: 0.22,
    hatOpen: 0.24,
    crash: 0.3,
    chug: 0.42,
    accent: 0.46,
    tremolo: 0.34,
  } satisfies Record<Instrument, number>,
  /** Avance de programmation (s) et période du séquenceur (ms). */
  lookaheadS: 0.14,
  tickMs: 30,
  /** Étouffement d'un accord par le suivant (s). */
  chokeS: 0.012,
} as const

/** Échantillons d'un morceau : la batterie, et chaque accord à chaque jeu de guitare. */
interface Kit {
  drums: Record<'kick' | 'snare' | 'hat' | 'hatOpen' | 'crash', AudioBuffer>
  chords: Map<string, AudioBuffer>
}

const drumKits = new WeakMap<BaseAudioContext, Kit['drums']>()

function bufferOf(context: BaseAudioContext, data: Float32Array): AudioBuffer {
  const buffer = context.createBuffer(1, data.length, context.sampleRate)
  buffer.getChannelData(0).set(data)
  return buffer
}

function drumsFor(context: BaseAudioContext): Kit['drums'] {
  let drums = drumKits.get(context)
  if (!drums) {
    const rate = context.sampleRate
    drums = {
      kick: bufferOf(context, renderKick(rate)),
      snare: bufferOf(context, renderSnare(rate)),
      hat: bufferOf(context, renderMetal(rate, 'hat')),
      hatOpen: bufferOf(context, renderMetal(rate, 'hatOpen')),
      crash: bufferOf(context, renderMetal(rate, 'crash')),
    }
    drumKits.set(context, drums)
  }
  return drums
}

/** Accords rendus, par contexte : `midi:jeu`. */
const chordBuffers = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>()

function chordBuffer(context: BaseAudioContext, midi: number, touch: ChordTouch): AudioBuffer {
  let cache = chordBuffers.get(context)
  if (!cache) {
    cache = new Map()
    chordBuffers.set(context, cache)
  }
  const key = `${midi}:${touch}`
  let buffer = cache.get(key)
  if (!buffer) {
    buffer = bufferOf(context, renderChord(context.sampleRate, midi, touch))
    cache.set(key, buffer)
  }
  return buffer
}

/** Rend d'avance tout ce dont le morceau aura besoin (batterie, accords de sa grille). */
function prepare(context: BaseAudioContext, song: ChallengeSong, groove: Groove) {
  drumsFor(context)
  const touches = new Set<ChordTouch>(['accent', 'chug'])
  if (groove.guitar.includes('t')) touches.add('tremolo')
  for (const chord of new Set(song.progression)) {
    for (const touch of touches) chordBuffer(context, chordRoot(song.rootMidi, chord), touch)
  }
}

/**
 * Instant de l'horloge audio (s) qui sonne à `perfMs` (horloge de
 * `performance.now()`), latence de sortie comprise quand le navigateur la donne.
 */
function audioTimeAt(context: AudioContext, perfMs: number): number {
  const stamp = context.getOutputTimestamp?.()
  if (stamp && stamp.contextTime && stamp.performanceTime) {
    return stamp.contextTime + (perfMs - stamp.performanceTime) / 1000
  }
  const latency = context.outputLatency || context.baseLatency || 0
  return context.currentTime + (perfMs - performance.now()) / 1000 - latency
}

export interface MusicOptions {
  /** Instant (horloge de `performance.now()`, ms) du premier temps de la première mesure. */
  anchorAt: number
  /** Niveau de la musique (voir `MUSIC`). */
  level: number
}

export interface MusicHandle {
  /** Arrête la musique, en fondu de `fadeS` secondes. */
  stop(fadeS?: number): void
}

interface Session {
  song: ChallengeSong
  groove: Groove
  options: MusicOptions
  bus: GainNode | null
  engine: Engine | null
  /** Prochain pas à programmer ; `null` tant que le son n'est pas prêt. */
  next: number | null
  timer: number
  guitar: { source: AudioBufferSourceNode; gain: GainNode } | null
  stop: (fadeS?: number) => void
}

let current: Session | null = null

/**
 * Lance la musique d'un morceau, calée sur `options.anchorAt` : les pas déjà
 * passés sont sautés, et ceux d'avant l'ancrage jouent l'intro. Arrête la
 * précédente. Sans son (navigateur muet, son coupé), elle attend en silence
 * qu'il revienne, au bon endroit du morceau.
 */
export function playMusic(song: ChallengeSong, options: MusicOptions): MusicHandle {
  current?.stop(0.08)
  unlockAudio()
  const session: Session = {
    song,
    groove: GROOVES[song.style],
    options,
    bus: null,
    engine: null,
    next: null,
    timer: 0,
    guitar: null,
    stop: (fadeS = 0.2) => {
      window.clearInterval(session.timer)
      if (current === session) current = null
      const { bus, engine } = session
      if (!bus || !engine) return
      const at = engine.context.currentTime
      bus.gain.cancelScheduledValues(at)
      bus.gain.setValueAtTime(bus.gain.value, at)
      bus.gain.linearRampToValueAtTime(0, at + Math.max(0.01, fadeS))
      window.setTimeout(() => bus.disconnect(), (fadeS + MUSIC.lookaheadS + 0.3) * 1000)
    },
  }
  current = session
  session.timer = window.setInterval(() => tick(session), MUSIC.tickMs)
  tick(session)
  return { stop: (fadeS) => session.stop(fadeS) }
}

/** Arrête la musique en cours, s'il y en a une. */
export function stopMusic(fadeS = 0.2) {
  current?.stop(fadeS)
}

function tick(session: Session) {
  const engine = readyEngine()
  if (!engine) {
    // Son coupé ou pas encore débloqué : on reprendra au bon pas.
    session.next = null
    return
  }
  const { context } = engine
  if (!session.bus || session.engine !== engine) {
    prepare(context, session.song, session.groove)
    const bus = context.createGain()
    bus.gain.value = session.options.level
    bus.connect(engine.master)
    session.bus = bus
    session.engine = engine
    // Les effets des temps forts (combo, victoire) s'accordent sur la tonique du morceau.
    engine.root = session.song.rootMidi % 12
  }
  const stepS = stepMsOf(session.song.bpm) / 1000
  const anchor = audioTimeAt(context, session.options.anchorAt)
  const now = context.currentTime
  if (session.next === null) {
    session.next = firstStepFrom(now + 0.03, anchor, stepS)
  }
  const horizon = now + MUSIC.lookaheadS
  for (let at = anchor + session.next * stepS; at <= horizon; at = anchor + session.next * stepS) {
    // Un réveil tardif (onglet ralenti) saute les pas déjà passés plutôt que de les entasser.
    if (at >= now - 0.02) schedule(session, engine, session.next, Math.max(at, now))
    session.next++
  }
}

function schedule(session: Session, engine: Engine, step: number, at: number) {
  const { context } = engine
  const bus = session.bus!
  const drums = drumsFor(context)
  for (const event of stepEvents(session.song, session.groove, step)) {
    const level = MUSIC.mix[event.instrument]
    if (event.chord === undefined) {
      play(context, bus, drums[event.instrument as keyof Kit['drums']], at, level)
      continue
    }
    const touch = event.instrument as ChordTouch
    const buffer = chordBuffer(context, chordRoot(session.song.rootMidi, event.chord), touch)
    // Une guitare ne joue qu'un accord à la fois : le suivant étouffe le précédent.
    const previous = session.guitar
    if (previous) {
      previous.gain.gain.setTargetAtTime(0, at, MUSIC.chokeS / 3)
      stopSource(previous.source, at + MUSIC.chokeS * 3)
    }
    const ring = touch === 'accent' ? session.groove.ringS : undefined
    session.guitar = play(context, bus, buffer, at, level, ring)
  }
}

function play(
  context: BaseAudioContext,
  bus: AudioNode,
  buffer: AudioBuffer,
  at: number,
  level: number,
  ringS?: number,
): { source: AudioBufferSourceNode; gain: GainNode } {
  const source = context.createBufferSource()
  source.buffer = buffer
  const gain = context.createGain()
  gain.gain.value = level
  source.connect(gain).connect(bus)
  source.start(at)
  if (ringS !== undefined && ringS < buffer.duration) {
    gain.gain.setValueAtTime(level, at + ringS)
    gain.gain.linearRampToValueAtTime(0, at + ringS + 0.08)
    stopSource(source, at + ringS + 0.1)
  }
  source.onended = () => gain.disconnect()
  return { source, gain }
}

/** Arrête une source à l'instant `at` ; certains navigateurs refusent un second arrêt. */
function stopSource(source: AudioBufferSourceNode, at: number) {
  try {
    source.stop(at)
  } catch {
    /* déjà arrêtée */
  }
}
