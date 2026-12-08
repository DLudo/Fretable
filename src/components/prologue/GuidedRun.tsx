import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

import { playMuted, playNote } from '@/audio'
import { RevealLayer } from '@/effects'
import { GAME_FEEL, INITIATION_RULES, NOTATION } from '@/game/config'
import type { GuessResult } from '@/game/engine/types'
import { createNeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { hintKey, hintOpacityAt, prologueRuns, rememberHint, useHints } from '@/game/initiation'
import { useKeyboardControls } from '@/game/input/useKeyboardControls'
import { noteName, type PitchClass } from '@/game/music/notes'
import { midiAt, STANDARD_TUNING } from '@/game/music/tuning'
import { Fretboard, type FretboardMarker } from '@/components/game/fretboard'
import { NoteNamesLayer } from '@/components/game/fretboard/NoteNamesLayer'
import { LevelProgress } from '@/components/game/hud'
import { Piano, type PianoFeedback } from '@/components/game/piano'
import { useBoardFit } from '@/components/game/useBoardFit'
import { useBoardImpact } from '@/components/game/useBoardImpact'
import { ease } from '@/theme/motion'

/**
 * Le prologue sur le manche : l'écran de jeu classique, sans chrono ni score.
 * Les notes naturelles s'y révèlent une à une, corde après corde (voir
 * `prologueRuns`) : il faut trouver chacune pour passer à la suivante. Une
 * erreur révèle la bonne note, comme en partie, puis la même revient. Le nom
 * de chaque note s'inscrit sur le manche et s'estompe à mesure des réussites,
 * comme dans tout le palier d'initiation.
 */

interface Step {
  /** Corde du parcours, et note dans cette corde. */
  run: number
  note: number
}

interface Shown {
  /** Identifiant unique : chaque apparition rejoue le point. */
  id: number
  shownAt: number
}

/** Annonce en cours : une corde qui s'ouvre, ou le parcours achevé. */
type Banner = { kind: 'string'; run: number } | { kind: 'end' }

export interface GuidedRunProps {
  /** Toutes les cordes parcourues : le palier s'ouvre. */
  onComplete: () => void
}

const tuning = STANDARD_TUNING
const now = () => performance.now()

export function GuidedRun({ onComplete }: GuidedRunProps): ReactNode {
  const runs = useMemo(() => prologueRuns(tuning), [])
  const layout = useMemo(() => createNeckLayout({ tuning }), [])
  const reduceMotion = useReducedMotion() ?? false

  const [step, setStep] = useState<Step>({ run: 0, note: 0 })
  const [shown, setShown] = useState<Shown | null>(null)
  const [banner, setBanner] = useState<Banner | null>({ kind: 'string', run: 0 })
  const [lastResult, setLastResult] = useState<GuessResult | null>(null)
  const [streak, setStreak] = useState(0)
  const nextId = useRef(0)
  const locked = shown === null
  // Révélation en cours : la note suivante attend ce minuteur (annulé si le prologue se ferme).
  const pending = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(pending.current), [])

  const run = runs[step.run]
  const target = run.notes[step.note]

  // Annonce d'une corde : le temps de la lire, puis sa première note.
  useEffect(() => {
    if (!banner) return
    const timer = window.setTimeout(
      () => {
        if (banner.kind === 'end') return onComplete()
        setBanner(null)
        setShown({ id: ++nextId.current, shownAt: now() })
      },
      banner.kind === 'end' ? INITIATION_RULES.stringIntroMs + 200 : INITIATION_RULES.stringIntroMs,
    )
    return () => window.clearTimeout(timer)
  }, [banner, onComplete])

  const { ref: boardRef, impact } = useBoardImpact()

  const guess = useCallback(
    (pc: PitchClass) => {
      if (!shown) return
      const at = now()
      const correct = pc === target.pc
      const nextStreak = correct ? streak + 1 : 0
      const challenge = {
        id: shown.id,
        stringIndex: target.stringIndex,
        fret: target.fret,
        pc: target.pc,
      }
      setLastResult({
        id: shown.id,
        challenge,
        guess: pc,
        correct,
        streak: nextStreak,
        at,
        reactionMs: at - shown.shownAt,
        basePoints: 0,
        multiplier: 1,
        points: 0,
        comboTriggered: false,
        assisted: false,
      })
      setStreak(nextStreak)
      setShown(null)
      rememberHint(target.stringIndex, target.fret, correct)
      impact(correct)
      const midi = midiAt(tuning, target.stringIndex, target.fret)
      if (correct) playNote(midi, target.stringIndex)
      else playMuted(midi, target.stringIndex)

      // Révélation : la note suivante, la même après une erreur, ou la corde suivante.
      const hold = correct ? GAME_FEEL.holdAfterCorrectMs : GAME_FEEL.holdAfterWrongMs
      pending.current = window.setTimeout(() => {
        if (!correct) return setShown({ id: ++nextId.current, shownAt: now() })
        if (step.note + 1 < run.notes.length) {
          setStep({ run: step.run, note: step.note + 1 })
          setShown({ id: ++nextId.current, shownAt: now() })
        } else if (step.run + 1 < runs.length) {
          setStep({ run: step.run + 1, note: 0 })
          setBanner({ kind: 'string', run: step.run + 1 })
        } else {
          setBanner({ kind: 'end' })
        }
      }, hold)
    },
    [shown, target, streak, step, run, runs, impact],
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

  const marker: FretboardMarker | null = shown
    ? { id: shown.id, stringIndex: target.stringIndex, fret: target.fret }
    : null
  const markerKey = shown ? hintKey(target.stringIndex, target.fret) : null
  const hints = useHints()
  const nameHint = markerKey ? hintOpacityAt(hints, markerKey) : 0

  const overlay = useCallback(
    (projection: BoardProjection) => (
      <>
        <NoteNamesLayer
          visible={nameHint > 0}
          layout={layout}
          projection={projection}
          highlight={markerKey}
          only={markerKey}
          opacity={nameHint}
        />
        <RevealLayer result={lastResult} layout={layout} projection={projection} />
      </>
    ),
    [layout, lastResult, markerKey, nameHint],
  )

  const {
    mainRef,
    pianoRef,
    maxWidth: boardMaxWidth,
  } = useBoardFit(layout.viewBox.width / layout.viewBox.height)

  // Notes trouvées sur la corde en cours (celle qu'on vient de trouver comprise, pendant sa révélation).
  const found = step.note + (lastResult?.correct && locked && !banner ? 1 : 0)

  return (
    <div data-slot="prologue-run" className="flex h-full flex-col overflow-hidden">
      <header className="flex shrink-0 flex-col gap-2 border-b border-border px-6 pt-3 pb-3 short:gap-1.5 short:pt-1.5 short:pb-1.5">
        <div className="flex items-baseline gap-3 pr-24">
          <span className="text-xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
            Initiation
          </span>
          <span data-slot="prologue-string" className="font-semibold">
            Corde de {run.name}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {step.run + 1} / {runs.length}
          </span>
          <span className="ml-auto text-sm tabular-nums">
            <span className="font-semibold">{Math.min(found, run.notes.length)}</span>
            <span className="text-muted-foreground"> / {run.notes.length} notes</span>
          </span>
        </div>
        <LevelProgress value={found} max={run.notes.length} pulseId={found} />
      </header>
      <main
        ref={mainRef}
        className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-[clamp(1rem,6vh,4.5rem)] px-4 pt-2 pb-[clamp(0.75rem,3vh,1.5rem)]"
      >
        <div ref={boardRef} className="relative w-full" style={{ maxWidth: boardMaxWidth }}>
          <Fretboard layout={layout} marker={marker} overlay={overlay} />
          <AnimatePresence>
            {banner && (
              <RunBanner
                key={bannerKey(banner)}
                banner={banner}
                runs={runs}
                reduceMotion={reduceMotion}
              />
            )}
          </AnimatePresence>
        </div>
        <div ref={pianoRef} className="w-full" inert={locked}>
          <Piano
            onPress={guess}
            pressed={pressed}
            sharpMode={sharpMode}
            feedback={feedback}
            disabled={banner !== null}
          />
        </div>
      </main>
    </div>
  )
}

const bannerKey = (banner: Banner) => (banner.kind === 'end' ? 'end' : `string-${banner.run}`)

/** Annonce posée sur le manche : la corde qui s'ouvre, ou le parcours achevé. */
function RunBanner({
  banner,
  runs,
  reduceMotion,
}: {
  banner: Banner
  runs: ReturnType<typeof prologueRuns>
  reduceMotion: boolean
}) {
  const run = banner.kind === 'string' ? runs[banner.run] : null
  const first = run?.notes[0]
  const last = run?.notes[run.notes.length - 1]
  const range =
    first && last ? `De ${noteName(first.pc, NOTATION)} à ${noteName(last.pc, NOTATION)}` : ''
  return (
    <motion.div
      data-slot="prologue-banner"
      role="status"
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
      initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.92 }}
      animate={{ opacity: 1, scale: 1, transition: { duration: 0.35, ease: ease.outBack } }}
      exit={{ opacity: 0, scale: reduceMotion ? 1 : 1.04, transition: { duration: 0.25 } }}
    >
      <div className="flex flex-col items-center gap-1 rounded-2xl border border-border bg-background/90 px-8 py-4 text-center shadow-[0_0_40px_color-mix(in_oklab,var(--background)_80%,transparent)] backdrop-blur-sm short:px-6 short:py-2.5">
        {run ? (
          <>
            <p className="text-xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
              Corde {runs.indexOf(run) + 1} sur {runs.length} · notes naturelles
            </p>
            <p className="text-3xl font-bold tracking-tight short:text-2xl">Corde de {run.name}</p>
            <p className="text-sm text-muted-foreground">
              {range}, case {first?.fret} à {last?.fret}
            </p>
          </>
        ) : (
          <>
            <p className="text-xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
              Prologue achevé
            </p>
            <p className="text-3xl font-bold tracking-tight short:text-2xl">Le manche est à toi</p>
            <p className="text-sm text-muted-foreground">Place au palier d’initiation.</p>
          </>
        )}
      </div>
    </motion.div>
  )
}
