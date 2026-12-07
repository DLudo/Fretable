import { useMemo, useState } from 'react'
import { Check, Copy, Flame, Power, RotateCcw, Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  AURA_COLOR_KEYS,
  AURA_COLOR_NAMES,
  AURA_FIELDS,
  DEFAULT_AURA_TUNING,
  readField,
  replaceAuraTuning,
  resetAuraTuning,
  setAuraTuning,
  useAuraTuning,
  writeField,
  type AuraField,
  type AuraKind,
} from '@/effects/ambient'
import { resolveCssColor } from '@/effects/kit'
import { auraAsCode } from './aura-code'
import { ColorField, Slider } from './fields'

/**
 * Barre latérale du lab, onglet « Aura du combo » : allume l'aura autour du
 * manche de la scène et règle finement halo et particules, pour le combo et
 * pour le combo enflammé. Les réglages s'appliquent aussitôt, au lab comme au
 * jeu ; « Copier pour le code » donne de quoi les reporter dans
 * `src/effects/ambient/combo-aura.config.ts`.
 */

const KIND_NAMES: Record<AuraKind, string> = { combo: 'Combo', fire: 'Combo enflammé' }
/** Valeur hexadécimale d'une couleur CSS (`var(--…)` compris), pour le sélecteur de couleur. */
function toHex(css: string): string {
  if (typeof document === 'undefined') return '#ffffff'
  const [r, g, b] = resolveCssColor(document.body, css).rgba
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`
}

const GROUPS: { id: AuraField['group']; title: string }[] = [
  { id: 'glow', title: 'Halo' },
  { id: 'particles', title: 'Particules' },
  { id: 'embers', title: 'Braises (feu)' },
  { id: 'root', title: 'Cadre' },
]

export interface AuraTunerProps {
  /** Aura allumée sur la scène (`null` : éteinte). */
  preview: AuraKind | null
  onPreview: (kind: AuraKind | null) => void
}

export function AuraTuner({ preview, onPreview }: AuraTunerProps) {
  const tuning = useAuraTuning()
  const [kind, setKind] = useState<AuraKind>('combo')
  const [copied, setCopied] = useState(false)
  const config = tuning[kind]
  const defaults = DEFAULT_AURA_TUNING[kind]
  const hex = useMemo(
    () => Object.fromEntries(AURA_COLOR_KEYS.map((key) => [key, toHex(config.colors[key])])),
    [config.colors],
  )

  const choose = (next: AuraKind) => {
    setKind(next)
    // L'aperçu suit l'aura réglée.
    if (preview) onPreview(next)
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(auraAsCode(tuning))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      window.prompt('Réglages à copier', JSON.stringify(tuning))
    }
  }

  const paste = async () => {
    try {
      replaceAuraTuning(JSON.parse(await navigator.clipboard.readText()))
    } catch {
      const raw = window.prompt('Collez des réglages (JSON)')
      if (raw) replaceAuraTuning(JSON.parse(raw))
    }
  }

  return (
    <div data-slot="aura-tuner" className="flex flex-col gap-4">
      <div>
        <h2 className="font-semibold">Aura du combo</h2>
        <p className="text-xs text-muted-foreground">
          Halo et particules autour du manche. Réglages appliqués aussitôt, ici et en jeu.
        </p>
      </div>

      <div role="tablist" aria-label="Aura" className="grid grid-cols-2 gap-1">
        {(Object.keys(KIND_NAMES) as AuraKind[]).map((id) => (
          <Button
            key={id}
            role="tab"
            size="sm"
            variant={id === kind ? 'secondary' : 'ghost'}
            aria-selected={id === kind}
            data-aura={id}
            onClick={() => choose(id)}
          >
            {id === 'fire' ? <Flame aria-hidden /> : <Sparkles aria-hidden />}
            {KIND_NAMES[id]}
          </Button>
        ))}
      </div>

      <div className="flex gap-2">
        <Button
          size="sm"
          className="flex-1"
          data-slot="aura-toggle"
          variant={preview ? 'secondary' : 'default'}
          onClick={() => onPreview(preview ? null : kind)}
        >
          <Power aria-hidden /> {preview ? "Éteindre l'aura" : "Allumer l'aura"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          title="Rallume l'aura pour revoir la gerbe et l'éclat du déclenchement"
          onClick={() => {
            onPreview(null)
            window.setTimeout(() => onPreview(kind), 30)
          }}
        >
          Redéclencher
        </Button>
      </div>

      <section className="flex flex-col gap-3">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Couleurs
        </h3>
        {AURA_COLOR_KEYS.map((key) => (
          <ColorField
            key={key}
            label={AURA_COLOR_NAMES[key]}
            value={hex[key]}
            onChange={(value) =>
              setAuraTuning(kind, { ...config, colors: { ...config.colors, [key]: value } })
            }
          />
        ))}
      </section>

      {GROUPS.map((group) => (
        <section key={group.id} className="flex flex-col gap-3">
          <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {group.title}
          </h3>
          {AURA_FIELDS.filter((field) => field.group === group.id).map((field) => {
            const value = readField(config, field)
            return (
              <Slider
                key={`${field.key}${field.index ?? ''}`}
                label={field.label}
                min={field.min}
                max={field.max}
                step={field.step}
                value={value}
                changed={value !== readField(defaults, field)}
                onChange={(next) => setAuraTuning(kind, writeField(config, field, next))}
              />
            )
          })}
        </section>
      ))}

      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button size="sm" variant="secondary" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? 'Copié' : 'Copier pour le code'}
        </Button>
        <Button size="sm" variant="ghost" onClick={paste}>
          Coller
        </Button>
        <Button size="sm" variant="ghost" onClick={() => resetAuraTuning(kind)}>
          <RotateCcw aria-hidden /> {KIND_NAMES[kind]}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => resetAuraTuning()}>
          <RotateCcw aria-hidden /> Tout
        </Button>
      </div>
    </div>
  )
}
