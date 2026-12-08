import type { ReactNode } from 'react'
import { PresenceContext } from 'motion/react'

/**
 * Rend à ses enfants leurs animations d'entrée. La page affichée d'emblée par
 * un `AnimatePresence initial={false}` les neutralise pour tout ce qui s'y
 * monte ensuite, jusqu'au départ de la page : sous ce composant, chaque
 * `initial` rejoue normalement (gerbe de feu, étoiles d'une victoire).
 */
export function PlayOnMount({ children }: { children: ReactNode }): ReactNode {
  return <PresenceContext.Provider value={null}>{children}</PresenceContext.Provider>
}
