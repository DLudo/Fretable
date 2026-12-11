import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'

import { basicsStep, reachBasicsStep, readBasics, resumeStep, useBasics } from '@/game/training'
import { BasicsEnd } from './BasicsEnd'
import { BasicsTrail } from './BasicsTrail'
import { DrillView } from './DrillView'
import { TheoryView } from './TheoryView'

export interface LearningBasicsScreenProps {
  /** Retour au Training camp (bouton, fil d'Ariane, ou touche Échap hors partie). */
  onBack: () => void
  onHome: () => void
  /** Custom practice, proposée à la fin du parcours. */
  onPractice: () => void
}

/**
 * Learning basics : le parcours explicatif du Training camp. Chaque principe
 * s'explique sur fond noir, puis se pratique sur le manche, une modale disant
 * d'abord ce qu'il faut faire ; la partie complétée ouvre le principe suivant.
 * Le fil d'Ariane, en haut, rouvre toute étape déjà atteinte. Le parcours
 * reprend là où le joueur l'avait laissé (au début, une fois achevé).
 */
export function LearningBasicsScreen({
  onBack,
  onHome,
  onPractice,
}: LearningBasicsScreenProps): ReactNode {
  const progress = useBasics()
  const [step, setStep] = useState(() => resumeStep(readBasics()))
  // L'étape ouverte compte comme atteinte (première visite comprise).
  useEffect(() => reachBasicsStep(step), [step])
  const reached = Math.max(progress.reached, step)
  const next = useCallback(() => setStep((current) => current + 1), [])
  const current = basicsStep(step)

  // Échap remonte au Training camp, sauf pendant une partie (on y tape des notes).
  useEffect(() => {
    if (current.kind === 'drill') return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [current.kind, onBack])

  return (
    <div data-slot="learning-basics" className="flex h-dvh flex-col overflow-hidden bg-black">
      <BasicsTrail step={step} reached={reached} onStep={setStep} onBack={onBack} />
      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          className="relative min-h-0 flex-1"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.35, ease: 'easeOut' } }}
          exit={{ opacity: 0, transition: { duration: 0.25, ease: 'easeIn' } }}
        >
          {current.kind === 'theory' ? (
            <TheoryView lesson={current.lesson} onNext={next} />
          ) : current.kind === 'drill' ? (
            <DrillView lesson={current.lesson} onDone={next} />
          ) : (
            <BasicsEnd onHome={onHome} onPractice={onPractice} onRestart={() => setStep(0)} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
