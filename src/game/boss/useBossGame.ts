import { useCallback, useEffect, useReducer } from 'react'

import type { Random } from '@/game/engine/challenge'
import { FULL_NECK_LEVEL, getLevel } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { STANDARD_TUNING, type Tuning } from '@/game/music/tuning'
import { createBossChart } from './chart'
import { bossReducer, createBossState, nextBossEventAt } from './reducer'
import type { BossAction, BossState } from './types'

const now = () => performance.now()

/**
 * Attente avant de vérifier qu'une fenêtre est close (ms), ou `null` si elle
 * l'est déjà (`now` au-delà de `missAt`). Un minuteur peut se réveiller un rien
 * trop tôt (délai tronqué, horloge arrondie) : on revérifie alors.
 */
export function missCheckDelay(missAt: number, now: number): number | null {
  return now > missAt ? null : Math.ceil(missAt - now) + 1
}

/** Réducteur aux réglages par défaut (`BOSS_RULES`), à la signature attendue par React. */
const reduce = (state: BossState, action: BossAction): BossState => bossReducer(state, action)

export interface BossGameOptions {
  tuning?: Tuning
  /** Hasard injectable (tests) ; `Math.random` par défaut. */
  random?: Random
  /** Niveau dont le boss reprend le périmètre (cordes, cases). */
  levelIndex?: number
}

/**
 * Boss final : relie le réducteur pur à l'horloge (`performance.now()`) et aux
 * entrées. Une minuterie juge « raté » chaque note dont la fenêtre se ferme
 * sans frappe ; l'affichage, lui, suit les images (voir `BossLayer`).
 */
export function useBossGame(options: BossGameOptions = {}) {
  const tuning = options.tuning ?? STANDARD_TUNING
  const random = options.random ?? Math.random
  // Le boss se joue sur tout le manche, sauf niveau imposé.
  const level = options.levelIndex === undefined ? FULL_NECK_LEVEL : getLevel(options.levelIndex)
  const [state, dispatch] = useReducer(reduce, undefined, () => createBossState())

  const start = useCallback(() => {
    const t = now()
    dispatch({ type: 'start', now: t, notes: createBossChart(level, tuning, random, t) })
  }, [level, tuning, random])

  const press = useCallback((pc: PitchClass) => dispatch({ type: 'press', pc, at: now() }), [])
  const release = useCallback((pc: PitchClass) => dispatch({ type: 'release', pc, at: now() }), [])
  const suspend = useCallback(() => dispatch({ type: 'suspend', at: now() }), [])
  const resume = useCallback(() => dispatch({ type: 'resume', at: now() }), [])

  // Fenêtre de la note en cours close sans frappe : raté ; maintien arrivé à
  // son terme : tenu. Le minuteur revérifie tant que l'instant n'est pas
  // réellement passé, sans quoi un réveil précoce laisserait la note sans
  // jugement (et la partie sans fin).
  const missAt = nextBossEventAt(state)
  useEffect(() => {
    if (missAt === null) return
    let timer = 0
    const check = () => {
      const t = now()
      const delay = missCheckDelay(missAt, t)
      if (delay === null) dispatch({ type: 'tick', at: t })
      else timer = window.setTimeout(check, delay)
    }
    check()
    return () => window.clearTimeout(timer)
  }, [missAt])

  return { state, start, press, release, suspend, resume, tuning, level }
}
