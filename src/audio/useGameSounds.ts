import { useEffect, useRef } from 'react'

import type { GameEventBus, GameEventMap } from '@/game/engine/events'
import { midiAt, type Tuning } from '@/game/music/tuning'
import { playMuted, playNote, setPad } from './engine'

/**
 * Sons d'une partie classique : une bonne réponse fait sonner la case à sa
 * vraie hauteur ; une note fausse, la corde étouffée. Le temps écoulé reste
 * muet, et la bonne note n'est jamais jouée après une erreur. Tant que la
 * partie se joue (`active`), une nappe discrète tient l'accord du fil
 * harmonique ; elle s'éteint en pause et en fin de partie.
 */
export function useGameSounds(events: GameEventBus, tuning: Tuning, active: boolean) {
  const chord = useRef<GameEventMap['chord'] | null>(null)
  const live = useRef(active)

  useEffect(
    () =>
      events.on('guess', ({ challenge, correct, guess }) => {
        if (guess === null) return
        const midi = midiAt(tuning, challenge.stringIndex, challenge.fret)
        if (correct) playNote(midi, challenge.stringIndex)
        else playMuted(midi, challenge.stringIndex)
      }),
    [events, tuning],
  )

  useEffect(
    () =>
      events.on('chord', (next) => {
        chord.current = next
        if (live.current) setPad(next)
      }),
    [events],
  )

  useEffect(() => {
    live.current = active
    setPad(active ? chord.current : null)
    if (!active) chord.current = null
  }, [active])

  useEffect(() => () => setPad(null), [])
}
