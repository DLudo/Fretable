import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { SlidersHorizontal } from 'lucide-react'

import { GameScreen, type ArcadeGame } from '@/components/game/GameScreen'
import { HomeButton } from '@/components/game/HomeButton'
import { Button } from '@/components/ui/button'
import { practiceLevel, readPractice, savePractice, type PracticeSettings } from '@/game/training'
import { PracticeSetup } from './PracticeSetup'

export interface CustomPracticeScreenProps {
  /** Retour au Training camp, depuis la modale de réglages. */
  onBack: () => void
  onHome: () => void
}

/**
 * Custom practice : la grande modale de réglages, puis la séance, jouée sur
 * l'écran de jeu classique (voir `practiceLevel`). Elle se lance dès la modale
 * refermée ; l'écran de fin propose de la rejouer telle quelle ou d'en
 * modifier les réglages, que le jeu retient d'une visite à l'autre.
 */
export function CustomPracticeScreen({ onBack, onHome }: CustomPracticeScreenProps): ReactNode {
  const [settings, setSettings] = useState<PracticeSettings>(readPractice)
  const [phase, setPhase] = useState<'setup' | 'play'>('setup')
  // Chaque séance remonte l'écran de jeu : son moteur lit le niveau au montage.
  const [run, setRun] = useState(0)
  const change = useCallback((next: PracticeSettings) => {
    setSettings(next)
    savePractice(next)
  }, [])
  const launch = useCallback(() => {
    setRun((n) => n + 1)
    setPhase('play')
  }, [])
  const setup = useCallback(() => setPhase('setup'), [])
  const game = useMemo<ArcadeGame>(
    () => ({
      level: practiceLevel(settings),
      rules: [],
      kind: 'practice',
      coins: false,
      autoStart: true,
      onReplay: launch,
      onSettings: setup,
    }),
    [settings, launch, setup],
  )

  if (phase === 'setup') {
    return <PracticeSetup settings={settings} onChange={change} onLaunch={launch} onBack={onBack} />
  }
  return (
    <GameScreen
      key={run}
      arcade={game}
      onHome={onHome}
      modeSwitch={
        <>
          <HomeButton onClick={onHome} />
          <Button
            variant="ghost"
            size="icon"
            data-slot="practice-settings"
            aria-label="Réglages de la séance"
            title="Réglages de la séance"
            className="size-7 shrink-0 text-muted-foreground"
            onClick={setup}
          >
            <SlidersHorizontal aria-hidden />
          </Button>
        </>
      }
    />
  )
}
