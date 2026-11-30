import { useEffect, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface SubScreenProps {
  /** `data-slot` de l'écran. */
  slot: string
  /** Titre de l'écran, dans l'en-tête. */
  title: string
  /** Surtitre discret, au-dessus du titre (« Monde actuel »). */
  eyebrow?: string
  /** Retour à l'accueil (bouton, ou touche Échap). */
  onBack: () => void
  /** Élément posé à droite du titre (calez-le avec `ml-auto`). */
  trailing?: ReactNode
  /** Classes de la zone de contenu, qui défile. */
  className?: string
  children: ReactNode
}

/**
 * Écran secondaire ouvert depuis l'accueil (inventaire, statistiques) : un
 * en-tête avec le retour à l'accueil et le titre, puis un contenu qui défile.
 */
export function SubScreen({
  slot,
  title,
  eyebrow,
  onBack,
  trailing,
  className,
  children,
}: SubScreenProps): ReactNode {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onBack])

  return (
    <div data-slot={slot} className="flex h-dvh flex-col overflow-hidden">
      <header className="flex shrink-0 items-center gap-2 border-b px-2 py-2 sm:px-4">
        <Button variant="ghost" size="sm" onClick={onBack} autoFocus>
          <ArrowLeft aria-hidden />
          Accueil
        </Button>
        {eyebrow ? (
          <div className="flex flex-col">
            <span className="text-[11px] leading-tight text-muted-foreground">{eyebrow}</span>
            <h1 className="text-base leading-tight font-semibold">{title}</h1>
          </div>
        ) : (
          <h1 className="text-base font-semibold">{title}</h1>
        )}
        {trailing}
      </header>
      {/* `relative` : les éléments positionnés en absolu (champs cachés des
          interrupteurs) défilent avec le contenu au lieu d'allonger la page. */}
      <main
        className={cn(
          'relative min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 short:py-4',
          className,
        )}
      >
        {children}
      </main>
    </div>
  )
}
