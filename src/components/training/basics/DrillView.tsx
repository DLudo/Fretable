import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Check, Play } from 'lucide-react'

import { GAME_BACKDROP_CLASS } from '@/components/game/backdrop'
import { KeyboardMap, PresenceLayer } from '@/components/game/overlays/panel'
import { blurThen, ENTER, LEAVE } from '@/components/game/overlays/transitions'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Kbd } from '@/components/ui/kbd'
import { LESSONS, naturalLadder, type Lesson } from '@/game/training'
import { cn } from '@/lib/utils'
import { ease } from '@/theme/motion'
import { DrillRun, type DrillProgress } from '../DrillRun'
import { FormulaStrip } from '../FormulaStrip'
import { TRAINING_LAYOUT } from '../layout'

/** Annonce d'une partie réussie, avant le principe suivant (ms). */
export const DRILL_SUCCESS_MS = 2200

export interface DrillViewProps {
  lesson: Lesson
  /** Partie complétée : le principe suivant (ou les félicitations). */
  onDone: () => void
}

/**
 * Partie d'un principe : le manche et le piano, ouverts par une modale qui dit
 * ce que le joueur doit faire. La dernière note trouvée, une annonce salue la
 * réussite, puis le parcours passe au principe suivant.
 */
export function DrillView({ lesson, onDone }: DrillViewProps): ReactNode {
  // Une nouvelle suite de notes à chaque passage sur la partie.
  const [notes] = useState(() => lesson.notes(Math.random))
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [done, setDone] = useState(false)
  const complete = useCallback(() => setDone(true), [])
  useEffect(() => {
    if (!done) return
    const timer = window.setTimeout(onDone, DRILL_SUCCESS_MS)
    return () => window.clearTimeout(timer)
  }, [done, onDone])
  const last = lesson.number === LESSONS.length

  return (
    <div data-slot="basics-drill" className={cn(GAME_BACKDROP_CLASS, 'relative h-full')}>
      <DrillRun
        title={`Partie ${lesson.number} · ${lesson.drill.title}`}
        layout={TRAINING_LAYOUT}
        notes={notes}
        startedAt={startedAt}
        onComplete={complete}
        aside={lesson.id === 'intervals' ? IntervalsAside : undefined}
      />
      <AnimatePresence>
        {startedAt === null && (
          <DrillIntro key="intro" lesson={lesson} onStart={() => setStartedAt(performance.now())} />
        )}
      </AnimatePresence>
      <AnimatePresence>{done && <DrillSuccess key="success" last={last} />}</AnimatePresence>
    </div>
  )
}

/** Notes naturelles de la corde de Mi grave, de Mi à Mi : la formule de la partie 2. */
const LOW_E = naturalLadder(0)

/**
 * Partie 2 : la formule des intervalles de la corde de Mi grave. En montant,
 * les notes déjà trouvées se nomment ; en redescendant, celles d'en dessous
 * redeviennent des inconnues, à déduire de nouveau.
 */
function IntervalsAside({ index, waiting }: DrillProgress): ReactNode {
  const top = LOW_E.length - 1
  const rising = index <= top
  const position = rising ? index : 2 * top - index
  const anchor = index === 0 ? null : rising ? position - 1 : position + 1
  return (
    <FormulaStrip
      notes={LOW_E}
      current={waiting ? position : null}
      anchor={waiting ? anchor : null}
      revealed={(i) => (rising ? i < position : i > position) || (i === position && !waiting)}
    />
  )
}

/** Modale d'introduction d'une partie : sa consigne, puis « C'est parti ». */
function DrillIntro({ lesson, onStart }: { lesson: Lesson; onStart: () => void }) {
  const reduceMotion = useReducedMotion()
  return (
    <PresenceLayer
      data-slot="drill-intro"
      className="absolute inset-0 z-50 flex overflow-y-auto bg-background/70 p-4 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: ENTER }}
      exit={{ opacity: 0, transition: LEAVE }}
    >
      <motion.div
        className="m-auto w-full max-w-md"
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0, transition: ENTER }}
      >
        <Card
          role="dialog"
          aria-labelledby="drill-intro-title"
          aria-describedby="drill-intro-instruction"
          className="shadow-lg short:gap-3 short:py-4"
        >
          <CardHeader className="gap-2">
            <p className="text-xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
              Partie {lesson.number} sur {LESSONS.length}
            </p>
            <CardTitle id="drill-intro-title" className="text-xl">
              {lesson.drill.title}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm text-muted-foreground short:gap-2">
            <p
              id="drill-intro-instruction"
              className="border-l-2 border-marker pl-3 text-lg leading-snug font-semibold text-balance text-foreground short:text-base"
            >
              {lesson.drill.instruction}
            </p>
            <p className="leading-relaxed">{lesson.drill.detail}</p>
            <p className="pointer-coarse:hidden short:hidden">
              Clique sur le piano ou joue au clavier :
            </p>
            <p className="hidden pointer-coarse:block">Touche le piano pour répondre.</p>
            <KeyboardMap />
          </CardContent>
          <CardFooter className="flex-col gap-2">
            <Button size="lg" className="w-full" autoFocus onClick={blurThen(onStart)}>
              <Play aria-hidden />
              C’est parti
            </Button>
            <p className="text-xs text-muted-foreground pointer-coarse:hidden short:hidden">
              ou appuie sur <Kbd>Entrée</Kbd>
            </p>
          </CardFooter>
        </Card>
      </motion.div>
    </PresenceLayer>
  )
}

/** Partie réussie : l'annonce posée sur le manche, le temps de passer à la suite. */
function DrillSuccess({ last }: { last: boolean }) {
  const reduceMotion = useReducedMotion() ?? false
  return (
    <motion.div
      data-slot="drill-success"
      role="status"
      className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-background/40"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.3 } }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
    >
      <motion.div
        className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-background/90 px-10 py-5 text-center shadow-[0_0_40px_color-mix(in_oklab,var(--background)_80%,transparent)] backdrop-blur-sm short:px-6 short:py-3"
        initial={{ scale: reduceMotion ? 1 : 0.9 }}
        animate={{ scale: 1, transition: { duration: 0.4, ease: ease.outBack } }}
      >
        <span className="flex size-10 items-center justify-center rounded-full bg-triad text-triad-foreground shadow-[0_0_24px_var(--triad-glow)] short:size-8">
          <Check aria-hidden className="size-5" strokeWidth={3} />
        </span>
        <p className="text-3xl font-bold tracking-tight short:text-2xl">Partie réussie&nbsp;!</p>
        <p className="text-sm text-muted-foreground">
          {last ? 'Le parcours est bouclé.' : 'Place au principe suivant.'}
        </p>
      </motion.div>
    </motion.div>
  )
}
