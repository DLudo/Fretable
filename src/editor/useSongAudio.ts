import { useCallback, useEffect, useState } from 'react'

import { decodeTrack } from '@/audio/track'
import { loadAudio } from './audio-store'

export interface SongAudioState {
  /** Bande décodée, prête à jouer ; `null` sans fichier. */
  buffer: AudioBuffer | null
  busy: boolean
  error: string | null
  /** Décode un fichier ; rend sa durée, ou `null` s'il est illisible. */
  load: (file: Blob) => Promise<{ durationMs: number } | null>
  clear: () => void
}

/** Bande audio du morceau : relue du navigateur à l'ouverture, décodée pour la lecture. */
export function useSongAudio(): SongAudioState {
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const stored = await loadAudio()
        if (!stored) return
        const decoded = await decodeTrack(await stored.blob.arrayBuffer())
        if (!cancelled) setBuffer(decoded)
      } catch {
        /* fichier gardé mais illisible : à déposer à nouveau */
      } finally {
        if (!cancelled) setBusy(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const load = useCallback(async (file: Blob) => {
    setBusy(true)
    setError(null)
    try {
      const decoded = await decodeTrack(await file.arrayBuffer())
      setBuffer(decoded)
      return { durationMs: decoded.duration * 1000 }
    } catch {
      setError('Ce fichier audio est illisible par le navigateur (WAV, MP3 ou OGG conseillés).')
      return null
    } finally {
      setBusy(false)
    }
  }, [])

  const clear = useCallback(() => {
    setBuffer(null)
    setError(null)
  }, [])

  return { buffer, busy, error, load, clear }
}
