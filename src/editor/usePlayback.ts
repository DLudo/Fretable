import { useCallback, useEffect, useRef, useState } from 'react'

import { playNote } from '@/audio'
import { setPad } from '@/audio/engine'
import { playTrack } from '@/audio/track'
import { midiAt, STANDARD_TUNING } from '@/game/music/tuning'
import { chordAt, msToTicks, ticksToMs, type BossSong } from '@/game/song'

export interface Playback {
  playing: boolean
  /** Position de lecture (ticks), à chaque image ; `null` à l'arrêt. */
  tick: number | null
  play: (fromTick: number) => void
  /** Arrête la lecture ; rend la position atteinte (ticks), ou `null` si rien ne jouait. */
  stop: () => number | null
}

/**
 * Lecture du morceau en temps réel, depuis une ligne : la position avance au
 * tempo du MIDI, la bande audio joue en synchronie (le tick 0 est son
 * début), et chaque note sonne sur sa corde en passant la ligne de frappe.
 * Sans bande audio, la grille d'accords du MIDI tient une nappe.
 */
export function usePlayback(song: BossSong, track: AudioBuffer | null): Playback {
  const [run, setRun] = useState<{ startedAt: number; fromTick: number } | null>(null)
  const [tick, setTick] = useState<number | null>(null)
  const reached = useRef<number | null>(null)
  const latest = useRef(song)
  useEffect(() => {
    latest.current = song
  })

  useEffect(() => {
    if (!run) return
    const stopTrack = track
      ? playTrack(track, { at: run.startedAt, offsetMs: ticksToMs(latest.current, run.fromTick) })
      : null
    let previous = run.fromTick - 1
    let frame = requestAnimationFrame(function step(now) {
      const current = latest.current
      const at = run.fromTick + msToTicks(current, now - run.startedAt)
      // Notes passées depuis l'image précédente : elles sonnent.
      for (const note of current.notes) {
        if (note.tick > previous && note.tick <= at) {
          playNote(midiAt(STANDARD_TUNING, note.stringIndex, note.fret), note.stringIndex)
        }
      }
      if (!track) {
        const chord = chordAt(current.backing?.chords ?? [], at)
        setPad(chord ? { root: chord.root, tones: chord.tones } : null)
      }
      previous = at
      reached.current = at
      setTick(at)
      frame = requestAnimationFrame(step)
    })
    return () => {
      cancelAnimationFrame(frame)
      stopTrack?.()
      setPad(null)
    }
  }, [run, track])

  const play = useCallback((fromTick: number) => {
    reached.current = fromTick
    setTick(fromTick)
    setRun({ startedAt: performance.now(), fromTick })
  }, [])

  const stop = useCallback(() => {
    const at = reached.current
    reached.current = null
    setRun(null)
    setTick(null)
    return at
  }, [])

  return { playing: run !== null, tick: run ? tick : null, play, stop }
}
