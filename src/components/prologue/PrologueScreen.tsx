import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { SkipForward } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { INITIATION_RULES } from '@/game/config'
import { GuidedRun } from './GuidedRun'
import { KeyboardStage } from './KeyboardStage'

export interface PrologueScreenProps {
  /** Prologue achevé, ou passé : l'écran du monde d'initiation prend le relais. */
  onDone: () => void
  /**
   * Tout premier lancement : rien à recouvrir, le prologue part du noir et la
   * description y apparaît en fondu (voir `isNewcomer`).
   */
  fromBlack?: boolean
}

/**
 * Prologue de l'initiation (l'« entraînement » de l'accueil), posé par-dessus
 * l'écran en cours : un lent fondu
 * au noir (2 s) ouvre sur la description du jeu et le clavier ; viennent
 * l'exercice des touches, puis, après un fondu d'une seconde, le manche, où
 * les notes naturelles se révèlent corde par corde. À la dernière, le
 * prologue s'efface (1 s) sur l'écran du monde.
 */
export function PrologueScreen({ onDone, fromBlack = false }: PrologueScreenProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  const [stage, setStage] = useState<'keyboard' | 'neck'>('keyboard')
  const openS = reduceMotion ? 0.3 : INITIATION_RULES.openFadeMs / 1000
  // Parti du noir, le prologue n'a rien à assombrir : la description vient plus tôt.
  const appearS = fromBlack ? openS / 2 : openS
  // Le fondu d'une seconde vers le manche : une moitié pour sortir, l'autre pour entrer.
  const halfFadeS = INITIATION_RULES.stageFadeMs / 2000

  return (
    <motion.div
      data-slot="prologue"
      role="dialog"
      aria-modal
      aria-label="Initiation"
      className="fixed inset-0 z-40 bg-background"
      initial={{ opacity: fromBlack ? 1 : 0 }}
      animate={{ opacity: 1, transition: { duration: openS, ease: 'easeInOut' } }}
      exit={{ opacity: 0, transition: { duration: INITIATION_RULES.stageFadeMs / 1000 } }}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={stage}
          className="absolute inset-0"
          initial={{ opacity: stage === 'keyboard' ? 1 : 0 }}
          animate={{ opacity: 1, transition: { duration: halfFadeS, ease: 'easeOut' } }}
          exit={{ opacity: 0, transition: { duration: halfFadeS, ease: 'easeIn' } }}
        >
          {stage === 'keyboard' ? (
            <KeyboardStage appearDelay={appearS} onComplete={() => setStage('neck')} />
          ) : (
            <GuidedRun onComplete={onDone} />
          )}
        </motion.div>
      </AnimatePresence>
      <motion.div
        className="absolute top-2.5 right-3 z-50"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { delay: appearS, duration: 0.6 } }}
      >
        <Button
          variant="ghost"
          size="sm"
          data-slot="prologue-skip"
          className="text-muted-foreground"
          onClick={onDone}
        >
          Passer
          <SkipForward aria-hidden />
        </Button>
      </motion.div>
    </motion.div>
  )
}
