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

const BASE_KEYS = ['intensity', 'size', 'fps'] as const
const MASK_KEYS = ['whiteThreshold', 'feather'] as const

/**
 * Barre latérale du lab, onglet « Grain » : un bruit fin sur les dégradés,
 * pour un rendu plus organique. Portée au choix (effets seuls ou tout
 * l'écran), intensité, taille et vitesse ; appliqué aussitôt au lab et au jeu.
 */
export function GrainTuner({ onPreview }: { onPreview: () => void }) {
  const grain = useGrain()
  const [copied, setCopied] = useState(false)
  const slider = (key: keyof typeof GRAIN_RANGES) => (
    <Slider
      key={key}
      {...GRAIN_RANGES[key]}
      value={grain[key]}
      changed={grain[key] !== DEFAULT_GRAIN[key]}
      onChange={(value) => setGrain({ ...grain, [key]: value })}
    />
  )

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

      <section className="flex flex-col gap-3">{BASE_KEYS.map(slider)}</section>

      <section data-slot="grain-mask" className="flex flex-col gap-3 border-t pt-3">
        <div>
          <h3 className="text-sm font-medium">Masque des blancs</h3>
          <p className="text-xs text-muted-foreground">
            {grain.scope === 'screen'
              ? 'En plein écran, la lumière douce épargne déjà les blancs purs ; ce masque ne joue que sur la portée « Effets seuls ».'
              : 'Le grain s’efface là où l’effet devient plus clair que le seuil, avec un fondu de part et d’autre.'}
          </p>
        </div>
        {MASK_KEYS.map(slider)}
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
