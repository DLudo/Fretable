import { useCallback, useEffect, useState } from 'react'

import { readSong, saveSong, type BossSong } from '@/game/song'

/** Gestes gardés pour l'annulation. */
const HISTORY_LIMIT = 200

/** Attente avant d'enregistrer le morceau dans le navigateur (ms). */
const SAVE_DELAY_MS = 300

interface History {
  past: BossSong[]
  present: BossSong
  future: BossSong[]
}

export interface SongHistory {
  song: BossSong
  /**
   * Change le morceau. `merge` : le geste prolonge le précédent (une note
   * qu'on allonge ligne à ligne) et ne s'annule qu'avec lui.
   */
  change: (update: (song: BossSong) => BossSong, options?: { merge?: boolean }) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

/**
 * Morceau de l'éditeur, avec son historique (annuler, rétablir), relu au
 * chargement et enregistré dans le navigateur à chaque changement.
 */
export function useSongHistory(): SongHistory {
  const [history, setHistory] = useState<History>(() => ({
    past: [],
    present: readSong(),
    future: [],
  }))

  const change = useCallback<SongHistory['change']>((update, { merge = false } = {}) => {
    setHistory((current) => {
      const next = update(current.present)
      if (next === current.present) return current
      return {
        past: merge ? current.past : [...current.past, current.present].slice(-HISTORY_LIMIT),
        present: next,
        future: [],
      }
    })
  }, [])

  const undo = useCallback(() => {
    setHistory((current) => {
      const previous = current.past.at(-1)
      if (!previous) return current
      return {
        past: current.past.slice(0, -1),
        present: previous,
        future: [current.present, ...current.future],
      }
    })
  }, [])

  const redo = useCallback(() => {
    setHistory((current) => {
      const [next, ...rest] = current.future
      if (!next) return current
      return { past: [...current.past, current.present], present: next, future: rest }
    })
  }, [])

  const song = history.present
  useEffect(() => {
    const timer = window.setTimeout(() => saveSong(song), SAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [song])

  return {
    song,
    change,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  }
}
