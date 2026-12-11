import { useCallback, useMemo, useState, type ReactNode } from 'react'

import { GameScreen } from '@/components/game/GameScreen'
import { arcadeRules } from '@/components/game/level-rules'
import { arcadeSetup } from '@/game/arcade'
import { currentWorld, readProgress } from '@/game/progress'
import { readStats } from '@/game/stats'

export interface ArcadeScreenProps {
  /** En tête du HUD : le retour à l'accueil. */
  leading?: ReactNode
  /** Retour à l'accueil, proposé à la fin de la partie. */
  onHome?: () => void
}

/**
 * Arcade : des parties rapides d'une minute, calées sur le temps de réaction
 * moyen du joueur (voir `@/game/arcade`). Chaque partie nourrit la moyenne ;
 * « Rejouer » remonte donc l'écran sur une partie recalée, dont le panneau de
 * départ annonce la nouvelle allure.
 */
export function ArcadeScreen({ leading, onHome }: ArcadeScreenProps): ReactNode {
  const [run, setRun] = useState(0)
  const replay = useCallback(() => setRun((n) => n + 1), [])
  return <ArcadeRun key={run} leading={leading} onHome={onHome} onReplay={replay} />
}

/** Une partie d'arcade, calée au montage sur la moyenne du moment. */
function ArcadeRun({
  leading,
  onHome,
  onReplay,
}: ArcadeScreenProps & { onReplay: () => void }): ReactNode {
  const [setup] = useState(() => arcadeSetup(readStats(), currentWorld(readProgress())))
  const arcade = useMemo(
    () => ({ level: setup.level, rules: arcadeRules(setup.pace), onReplay }),
    [setup, onReplay],
  )
  return <GameScreen arcade={arcade} modeSwitch={leading} onHome={onHome} />
}
