import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

import { playMuted, playNote } from '@/audio'
import { RevealLayer } from '@/effects'
import { GAME_FEEL, NOTATION } from '@/game/config'
import type { GuessResult } from '@/game/engine/types'
import type { NeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { useKeyboardControls } from '@/game/input/useKeyboardControls'
import { noteName, type PitchClass } from '@/game/music/notes'
import { midiAt } from '@/game/music/tuning'
import type { DrillNote } from '@/game/training'
import { Fretboard, type FretboardMarker } from '@/components/game/fretboard'
import { LevelProgress } from '@/components/game/hud'
import { Piano, type PianoFeedback } from '@/components/game/piano'
import { useBoardFit } from '@/components/game/useBoardFit'
import { useBoardImpact } from '@/components/game/useBoardImpact'
import { ease } from '@/theme/motion'
import { NeckLabelsLayer, type NeckLabel, type NeckLink } from './NeckLabels'

/**
 * Partie du Learning basics : l'écran de jeu classique, sans chrono ni score,
 * sur une suite de notes imposée (voir `Lesson.notes`). Chaque note porte sa
 * consigne (« +1 ton », « Octave »…) et, s'il y a lieu, sa note d'appui,
 * nommée en filigrane et reliée à elle. Une erreur révèle la bonne note, puis
 * la même revient : la partie s'achève à la dernière note trouvée.
 */

interface Shown {
  /** Identifiant unique : chaque apparition rejoue le point. */
  id: number
  shownAt: number
}

/** Avancée de la partie, pour le bandeau propre à un principe. */
export interface DrillProgress {
  /** Note en cours (index dans `notes`). */
  index: number
  /** Notes trouvées. */
  found: number
  /** La note en cours est-elle affichée (et non en cours de révélation) ? */
  waiting: boolean
}

export interface DrillRunProps {
  /** Titre de la partie, en tête (« Partie 2 · Intervalles »). */
  title: string
  layout: NeckLayout
  notes: readonly DrillNote[]
  /**
   * Départ de la partie (horloge `performance.now()`), au geste qui referme sa
   * modale d'introduction ; `null` tant qu'elle est ouverte.
   */
  startedAt: number | null
  /** Toutes les notes trouvées. */
  onComplete: () => void
  /** Bandeau propre au principe, entre le manche et le piano (la formule des intervalles). */
  aside?: (progress: DrillProgress) => ReactNode
}

const now = () => performance.now()

export function DrillRun({
  title,
  layout,
  notes,
  startedAt,
  onComplete,
  aside,
}: DrillRunProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  const [index, setIndex] = useState(0)
  // La première note attend le départ ; elle paraît avec lui (voir `live`).
  const [shown, setShown] = useState<Shown | null>({ id: 1, shownAt: 0 })
  const [lastResult, setLastResult] = useState<GuessResult | null>(null)
  const [streak, setStreak] = useState(0)
  const [finished, setFinished] = useState(false)
  const nextId = useRef(1)
  // Révélation en cours : la note suivante attend ce minuteur (annulé si la partie se ferme).
  const pending = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(pending.current), [])

  const target = notes[Math.min(index, notes.length - 1)]

  // La modale refermée, la partie court.
  const live = startedAt !== null

  useEffect(() => {
    if (finished) onComplete()
  }, [finished, onComplete])

  const { ref: boardRef, impact } = useBoardImpact()

  const guess = useCallback(
    (pc: PitchClass) => {
      if (!shown || startedAt === null) return
      const at = now()
      const correct = pc === target.pc
      const nextStreak = correct ? streak + 1 : 0
      setLastResult({
        id: shown.id,
        challenge: {
          id: shown.id,
          stringIndex: target.stringIndex,
          fret: target.fret,
          pc: target.pc,
        },
        guess: pc,
        correct,
        streak: nextStreak,
        at,
        // La première note a paru au départ de la partie.
        reactionMs: at - (shown.shownAt || startedAt),
        basePoints: 0,
        multiplier: 1,
        points: 0,
        comboTriggered: false,
        assisted: false,
      })
      setStreak(nextStreak)
      setShown(null)
      impact(correct)
      const midi = midiAt(layout.tuning, target.stringIndex, target.fret)
      if (correct) playNote(midi, target.stringIndex)
      else playMuted(midi, target.stringIndex)

      // Révélation : la note suivante, ou la même après une erreur.
      const hold = correct ? GAME_FEEL.holdAfterCorrectMs : GAME_FEEL.holdAfterWrongMs
      pending.current = window.setTimeout(() => {
        if (!correct) return setShown({ id: ++nextId.current, shownAt: now() })
        if (index + 1 < notes.length) {
          setIndex(index + 1)
          setShown({ id: ++nextId.current, shownAt: now() })
        } else {
          setFinished(true)
        }
      }, hold)
    },
    [shown, startedAt, target, streak, index, notes.length, impact, layout.tuning],
  )

  const { sharpMode, pressed } = useKeyboardControls({ onNote: guess })

  const feedback = useMemo<PianoFeedback | null>(
    () =>
      lastResult && {
        id: lastResult.id,
        guess: lastResult.guess,
        answer: lastResult.challenge.pc,
        correct: lastResult.correct,
      },
    [lastResult],
  )

  const waiting = live && shown !== null
  const marker: FretboardMarker | null =
    waiting && shown ? { id: shown.id, stringIndex: target.stringIndex, fret: target.fret } : null

  // Note d'appui : nommée en filigrane, reliée à la note à trouver tant qu'elle attend.
  const anchor = live && !finished ? target.anchor : undefined
  const labels = useMemo<readonly NeckLabel[]>(
    () =>
      anchor
        ? [
            {
              key: `anchor:${anchor.stringIndex}:${anchor.fret}`,
              stringIndex: anchor.stringIndex,
              fret: anchor.fret,
              text: noteName(anchor.pc, NOTATION),
              tone: 'soft',
            },
          ]
        : [],
    [anchor],
  )
  const links = useMemo<readonly NeckLink[]>(
    () =>
      anchor && waiting
        ? [
            {
              key: `link:${index}`,
              from: anchor,
              to: target,
            },
          ]
        : [],
    [anchor, waiting, index, target],
  )

  const overlay = useCallback(
    (projection: BoardProjection) => (
      <>
        <NeckLabelsLayer
          layout={layout}
          projection={projection}
          labels={labels}
          links={links}
          scale={0.85}
        />
        <RevealLayer result={lastResult} layout={layout} projection={projection} />
      </>
    ),
    [layout, labels, links, lastResult],
  )

  const {
    mainRef,
    pianoRef,
    maxWidth: boardMaxWidth,
  } = useBoardFit(layout.viewBox.width / layout.viewBox.height)

  // Notes trouvées (celle qu'on vient de trouver comprise, pendant sa révélation).
  const found = finished ? notes.length : index + (lastResult?.correct && !shown ? 1 : 0)
  const cue = live && !finished ? target.cue : null

  return (
    <div
      data-slot="drill-run"
      data-target={waiting ? `${target.stringIndex}:${target.fret}` : undefined}
      className="flex h-full flex-col overflow-hidden"
    >
      <header className="flex shrink-0 flex-col gap-2 px-6 pt-3 pb-2 short:gap-1 short:pt-1.5 short:pb-1">
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
            {title}
          </span>
          <div className="flex min-w-0 flex-1 justify-center">
            <AnimatePresence mode="popLayout" initial={false}>
              {cue && (
                <motion.span
                  key={`${index}:${cue}`}
                  data-slot="drill-cue"
                  className="flex items-center gap-2 rounded-full border border-border bg-background/80 px-3 py-1 text-sm font-semibold backdrop-blur-sm short:py-0.5"
                  initial={{ opacity: 0, y: reduceMotion ? 0 : -6 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: { duration: 0.25, ease: ease.outQuart },
                  }}
                  exit={{ opacity: 0, transition: { duration: 0.12 } }}
                >
                  {target.anchor && (
                    <span className="text-muted-foreground">
                      {noteName(target.anchor.pc, NOTATION)}
                    </span>
                  )}
                  <span>{cue}</span>
                  {target.anchor && <span className="text-muted-foreground">?</span>}
                </motion.span>
              )}
            </AnimatePresence>
          </div>
          <span className="text-sm tabular-nums">
            <span className="font-semibold">{found}</span>
            <span className="text-muted-foreground"> / {notes.length} notes</span>
          </span>
        </div>
        <LevelProgress value={found} max={notes.length} pulseId={found} />
      </header>
      <main
        ref={mainRef}
        className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-[clamp(0.75rem,5vh,3.5rem)] px-4 pt-2 pb-[clamp(0.75rem,3vh,1.5rem)]"
      >
        <div ref={boardRef} className="relative w-full" style={{ maxWidth: boardMaxWidth }}>
          <Fretboard layout={layout} marker={marker} overlay={overlay} />
        </div>
        <div
          ref={pianoRef}
          className="flex w-full flex-col items-center gap-3 short:gap-1.5"
          inert={!waiting}
        >
          {aside?.({ index, found, waiting })}
          <Piano
            onPress={guess}
            pressed={pressed}
            sharpMode={sharpMode}
            feedback={feedback}
            disabled={!live}
          />
        </div>
      </main>
    </div>
  )
}
