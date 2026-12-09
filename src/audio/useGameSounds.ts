import { useEffect, useRef } from 'react'

import type { GameEventBus, GameEventMap } from '@/game/engine/events'
import { midiAt, type Tuning } from '@/game/music/tuning'
import { isCritical } from '@/game/engine/scoring'
import { playMuted, playNote, setPad } from './engine'
import { comboSound, playComboFire, playComboStart, playCritical, playVictory } from './sfx'

/**
 * Sons d'une partie classique : une bonne réponse fait sonner la case à sa
 * vraie hauteur ; une note fausse, la corde étouffée. Le temps écoulé reste
 * muet, et la bonne note n'est jamais jouée après une erreur. Tant que la
 * partie se joue (`active`), une nappe discrète tient l'accord du fil
 * harmonique ; elle s'éteint en pause et en fin de partie. Les temps forts
 * ont leur effet : coup critique, combo qui s'allume, combo qui s'enflamme
 * (`comboTier`, voir `comboTier` des sélecteurs), et la victoire sa cadence.
 */
export function useGameSounds(
  events: GameEventBus,
  tuning: Tuning,
  active: boolean,
  comboTier: 'combo' | 'fire' | null = null,
) {
  const chord = useRef<GameEventMap['chord'] | null>(null)
  const live = useRef(active)

  useEffect(
    () =>
      events.on('guess', ({ challenge, correct, guess, reactionMs }) => {
        if (guess === null) return
        // Aura Crusher : une note double sonne ses deux cordes ensemble.
        const strings = challenge.pair ? [challenge, challenge.pair] : [challenge]
        for (const { stringIndex, fret } of strings) {
          const midi = midiAt(tuning, stringIndex, fret)
          if (correct) playNote(midi, stringIndex)
          else playMuted(midi, stringIndex)
        }
        if (correct && reactionMs !== null && isCritical(reactionMs)) playCritical()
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

  useComboSounds(comboTier)

  useEffect(() => events.on('phase', (phase) => phase === 'won' && playVictory()), [events])

  useEffect(() => () => setPad(null), [])
}

/**
 * Effets du combo, à chaque montée de palier : il s'allume (`combo`), puis
 * s'enflamme (`fire`). Un combo qui s'éteint, ou une partie qui s'arrête, reste muet.
 */
export function useComboSounds(tier: 'combo' | 'fire' | null) {
  const previous = useRef(tier)
  useEffect(() => {
    const from = previous.current
    previous.current = tier
    const sound = comboSound(from, tier)
    if (sound === 'fire') playComboFire()
    else if (sound === 'start') playComboStart()
  }, [tier])
}
