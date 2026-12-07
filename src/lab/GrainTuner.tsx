import { useState } from 'react'
import { Check, Copy, RotateCcw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DEFAULT_GRAIN,
  GRAIN_RANGES,
  GRAIN_SCOPE_NAMES,
  GRAIN_SCOPES,
  resetGrain,
  setGrain,
  useGrain,
} from '@/effects/grain'
import { Slider } from './fields'

/**
 * Barre latérale du lab, onglet « Grain » : un bruit fin sur les dégradés,
 * pour un rendu plus organique. Portée au choix (effets seuls ou tout
 * l'écran), intensité, taille et vitesse ; appliqué aussitôt au lab et au jeu.
 */
export function GrainTuner({ onPreview }: { onPreview: () => void }) {
  const grain = useGrain()
  const [copied, setCopied] = useState(false)
  const keys = Object.keys(GRAIN_RANGES) as (keyof typeof GRAIN_RANGES)[]

  const copy = async () => {
    const code = `export const DEFAULT_GRAIN: GrainSettings = ${JSON.stringify(grain, null, 2)
      .replace(/"([a-zA-Z]+)":/g, '$1:')
      .replace(/"/g, "'")}\n`
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      window.prompt('Réglages à copier', code)
    }
  }

  return (
    <div data-slot="grain-tuner" className="flex flex-col gap-4">
      <div>
        <h2 className="font-semibold">Grain</h2>
        <p className="text-xs text-muted-foreground">
          Un bruit fin sur les dégradés, renouvelé à chaque image : le rendu devient plus organique.
          Appliqué aussitôt, ici et en jeu.
        </p>
      </div>

      <div role="radiogroup" aria-label="Portée" className="grid grid-cols-3 gap-1">
        {GRAIN_SCOPES.map((scope) => (
          <Button
            key={scope}
            role="radio"
            size="sm"
            variant={grain.scope === scope ? 'secondary' : 'ghost'}
            aria-checked={grain.scope === scope}
            data-scope={scope}
            onClick={() => setGrain({ ...grain, scope })}
          >
            {GRAIN_SCOPE_NAMES[scope]}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {grain.scope === 'effects'
          ? "Le grain ronge les impacts et l'aura, sans calque supplémentaire : quasi gratuit."
          : grain.scope === 'screen'
            ? 'Un voile de grain en lumière douce couvre tout l’écran : plus cinématographique, mais un calque plein écran de plus à composer.'
            : 'Dégradés lisses, sans grain.'}
      </p>

      <Button size="sm" variant="outline" onClick={onPreview}>
        Jouer un aperçu (lent → critique)
      </Button>

      <section className="flex flex-col gap-3">
        {keys.map((key) => (
          <Slider
            key={key}
            {...GRAIN_RANGES[key]}
            value={grain[key]}
            changed={grain[key] !== DEFAULT_GRAIN[key]}
            onChange={(value) => setGrain({ ...grain, [key]: value })}
          />
        ))}
      </section>

      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button size="sm" variant="secondary" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? 'Copié' : 'Copier pour le code'}
        </Button>
        <Button size="sm" variant="ghost" onClick={resetGrain}>
          <RotateCcw aria-hidden /> Réinitialiser
        </Button>
      </div>
    </div>
  )
}
