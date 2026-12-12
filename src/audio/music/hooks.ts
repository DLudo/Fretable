import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'

import type { ChallengeSong } from '@/game/challenges/catalog'
import { MUSIC, playMusic, type MusicHandle } from './player'
import { musicAnchor } from './sequence'

/** Combat en musique, tel que la musique le voit. */
interface FightState {
  phase: 'ready' | 'playing' | 'won' | 'lost'
  suspendedAt: number | null
  cursor: number
  notes: readonly { hitAt: number; bonus?: true; onBeat?: true }[]
}

/**
 * Musique d'un combat de challenge : elle part avec le combat, intro comprise,
 * calée pour que chaque note de la cadence tombe sur un temps, se tait pendant
 * une suspension et reprend au bon endroit, recalée sur les notes décalées
 * par la reprise. Le boss tombé ou le joueur K.O., elle s'éteint en fondu.
 * Sans morceau (`song` nul), rien ne joue.
 */
export function useFightMusic(
  song: ChallengeSong | null,
  state: FightState,
  intervalMs: number,
): void {
  const playing = state.phase === 'playing' && state.suspendedAt === null
  const anchor = useMemo(
    () => (playing ? musicAnchor(state.notes, state.cursor, intervalMs) : null),
    [playing, state.notes, state.cursor, intervalMs],
  )
  // L'ancrage ne bouge qu'au départ et à la reprise : arrondi, il ne relance rien d'autre.
  const anchorMs = anchor === null ? null : Math.round(anchor)
  // Lue au nettoyage : les effets de mise en page passent avant lui.
  const phase = useRef(state.phase)
  useLayoutEffect(() => {
    phase.current = state.phase
  })
  useEffect(() => {
    if (!song || anchorMs === null) return
    const handle = playMusic(song, { anchorAt: anchorMs, level: MUSIC.level })
    // Fin du combat : un fondu plus long ; suspension, la musique se tait aussitôt.
    return () => handle.stop(phase.current === 'playing' ? 0.08 : 0.6)
  }, [song, anchorMs])
}

/**
 * Aperçu de la musique d'un challenge, à l'écran de sélection : il part peu
 * après la sélection (le temps de la parcourir au clavier sans tout lancer),
 * boucle sur le morceau, et se tait quand la page est masquée ou l'écran quitté.
 */
export function useMusicPreview(song: ChallengeSong | null, delayMs = 350): void {
  const handle = useRef<MusicHandle | null>(null)
  useEffect(() => {
    if (!song) return
    let timer = 0
    const start = () => {
      handle.current?.stop(0.25)
      handle.current = playMusic(song, {
        anchorAt: performance.now() + 60,
        level: MUSIC.previewLevel,
      })
    }
    const stop = (fadeS: number) => {
      window.clearTimeout(timer)
      handle.current?.stop(fadeS)
      handle.current = null
    }
    const onVisibility = () => {
      if (document.hidden) stop(0.1)
      else timer = window.setTimeout(start, delayMs)
    }
    if (!document.hidden) timer = window.setTimeout(start, delayMs)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      stop(0.3)
    }
  }, [song, delayMs])
}
