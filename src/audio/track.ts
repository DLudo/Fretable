import { readyEngine, unlockAudio } from './engine'

/*
 * Bande audio d'un morceau (éditeur de morceaux) : décodée une fois, puis
 * jouée sur la sortie du jeu (volume des réglages), calée sur l'horloge
 * `performance.now()` des notes.
 */

/** Décode un fichier audio (WAV, MP3, OGG…) ; lève une erreur s'il est illisible. */
export async function decodeTrack(data: ArrayBuffer): Promise<AudioBuffer> {
  const context = unlockAudio()
  if (!context) throw new Error('Ce navigateur ne lit pas l’audio (Web Audio indisponible).')
  return context.decodeAudioData(data)
}

export interface TrackStart {
  /** Instant (`performance.now()`) où la bande doit en être à `offsetMs`. */
  at: number
  /** Position dans la bande à cet instant (ms). */
  offsetMs: number
  /** Boucle : la bande reprend à `startMs` en atteignant `endMs`. */
  loop?: { startMs: number; endMs: number }
}

/** Joue la bande ; rend de quoi l'arrêter (un bref fondu évite le clic). */
export function playTrack(buffer: AudioBuffer, { at, offsetMs, loop }: TrackStart): () => void {
  const engine = readyEngine()
  if (!engine) return () => {}
  const { context } = engine
  const delayS = (at - performance.now()) / 1000
  const when = context.currentTime + Math.max(0, delayS)
  // Déjà en retard : la bande part aussitôt, d'autant plus loin.
  let offset = offsetMs / 1000 + Math.max(0, -delayS)
  const source = context.createBufferSource()
  source.buffer = buffer
  if (loop && loop.endMs > loop.startMs) {
    const start = loop.startMs / 1000
    const end = Math.min(buffer.duration, loop.endMs / 1000)
    source.loop = true
    source.loopStart = start
    source.loopEnd = end
    if (offset >= end && end > start) offset = start + ((offset - start) % (end - start))
  } else if (offset >= buffer.duration) {
    return () => {}
  }
  const gain = context.createGain()
  source.connect(gain).connect(engine.master)
  source.start(when, Math.max(0, offset))
  source.onended = () => gain.disconnect()
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    const now = context.currentTime
    gain.gain.setTargetAtTime(0, now, 0.015)
    source.stop(now + 0.08)
  }
}
