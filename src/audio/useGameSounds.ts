import { useEffect } from 'react'

import type { GameEventBus } from '@/game/engine/events'
import { midiAt, type Tuning } from '@/game/music/tuning'
import { playMuted, playNote } from './engine'

/**
 * Sons d'une partie classique : une bonne réponse fait sonner la case à sa
 * vraie hauteur ; une note fausse, la corde étouffée. Le temps écoulé reste
 * muet, et la bonne note n'est jamais jouée après une erreur.
 */
export function useGameSounds(events: GameEventBus, tuning: Tuning) {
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
}
