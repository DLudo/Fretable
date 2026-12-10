import { useMemo, useState } from 'react'
import { Check, Copy, Power, RotateCcw, TriangleAlert, Zap } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { HIT_TIER_NAMES, HIT_TIERS, type HitTier } from '@/effects/impact'
import { resolveCssColor } from '@/effects/kit'
import {
  ORB_COLOR_KEYS,
  ORB_COLOR_NAMES,
  ORB_FIELDS,
  ORB_QUALITIES,
  ORB_QUALITY_TIERS,
  orbAsCode,
  readOrbField,
  resetOrbTuning,
  sanitizeOrb,
  setOrbTuning,
  useOrbTuning,
  VORTEX_ORB,
  writeOrbField,
  type OrbField,
  type OrbQuality,
} from '@/effects/orb'
import { ColorField, Slider } from './fields'
import { useOrbStats } from './orb-stats'

/**
 * Barre latérale du lab, onglet « Orbe » : l'orbe tourbillonnante violette,
 * à l'essai pour remplacer le halo violet des notes de boss. Elle n'existe
 * que dans le lab ; ses réglages sont gardés dans ce navigateur, et « Copier
 * pour le code » donne de quoi les reporter dans `src/effects/orb/orb.config.ts`.
 */

const GROUPS: { id: OrbField['group']; title: string }[] = [
  { id: 'vortex', title: 'Fumée et tourbillon' },
  { id: 'particles', title: 'Particules' },
  { id: 'motion', title: 'Apparition' },
  { id: 'burst', title: 'Explosion à la frappe' },
]

/** Valeur hexadécimale d'une couleur CSS (`var(--…)` compris), pour le sélecteur de couleur. */
function toHex(css: string): string {
  if (typeof document === 'undefined') return '#ffffff'
  const [r, g, b] = resolveCssColor(document.body, css).rgba
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`
}

const formatter = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

export interface OrbTunerProps {
  /** Orbe allumée sur la scène. */
  on: boolean
  onToggle: (on: boolean) => void
  /** Rejoue l'apparition. */
  onReplay: () => void
  /** Trouve la note : l'orbe explose, puis revient. */
  onHit: () => void
  /** Impact de frappe joué par-dessus l'explosion (`null` : aucun). */
  impact: HitTier | null
  onImpact: (impact: HitTier | null) => void
  /** Halo violet classique affiché à côté, pour comparer. */
  compare: boolean
  onCompare: (compare: boolean) => void
  quality: OrbQuality
  onQuality: (quality: OrbQuality) => void
  /** WebGL indisponible sur ce navigateur. */
  unsupported: boolean
  disabled?: boolean
}

export function OrbTuner({
  on,
  onToggle,
  onReplay,
  onHit,
  impact,
  onImpact,
  compare,
  onCompare,
  quality,
  onQuality,
  unsupported,
  disabled = false,
}: OrbTunerProps) {
  const config = useOrbTuning()
  const stats = useOrbStats()
  const [copied, setCopied] = useState(false)
  const hex = useMemo(
    () => Object.fromEntries(ORB_COLOR_KEYS.map((key) => [key, toHex(config.colors[key])])),
    [config.colors],
  )

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(orbAsCode(config))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      window.prompt('Réglages à copier', JSON.stringify(config))
    }
  }

  const paste = async () => {
    try {
      setOrbTuning(sanitizeOrb(JSON.parse(await navigator.clipboard.readText())))
    } catch {
      const raw = window.prompt('Collez des réglages (JSON)')
      if (raw) setOrbTuning(sanitizeOrb(JSON.parse(raw)))
    }
  }

  return (
    <div data-slot="orb-tuner" className="flex flex-col gap-4">
      <div>
        <h2 className="font-semibold">Orbe tourbillonnante</h2>
        <p className="text-xs text-muted-foreground">
          Une fumée violette tourbillonnante autour de la note, qui explose quand on la trouve, à
          l’essai pour remplacer le halo violet des boss. Le jeu n’en sait rien : elle ne vit que
          dans le lab.
        </p>
      </div>

      {unsupported && (
        <p className="flex items-start gap-2 rounded-md border border-destructive/40 p-2 text-xs text-destructive">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          WebGL est indisponible sur ce navigateur : l’orbe ne peut pas s’afficher.
        </p>
      )}

      <div className="flex gap-2">
        <Button
          size="sm"
          className="flex-1"
          data-slot="orb-toggle"
          variant={on ? 'secondary' : 'default'}
          onClick={() => onToggle(!on)}
        >
          <Power aria-hidden /> {on ? "Éteindre l'orbe" : "Allumer l'orbe"}
        </Button>
        <Button size="sm" variant="outline" disabled={!on} onClick={onReplay}>
          Rejouer
        </Button>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={!on || disabled}
        title="L'orbe explose, puis revient comme pour la note suivante"
        onClick={onHit}
      >
        <Zap aria-hidden /> Trouver la note
      </Button>
      <label className="flex items-center justify-between gap-2 text-xs">
        Impact de frappe par-dessus
        <select
          data-slot="orb-impact"
          className="rounded-md border bg-background px-2 py-1 text-xs"
          value={impact ?? ''}
          onChange={(e) => {
            const value = e.target.value
            onImpact(HIT_TIERS.find((tier) => tier === value) ?? null)
          }}
        >
          <option value="">Aucun</option>
          {HIT_TIERS.map((tier) => (
            <option key={tier} value={tier}>
              {HIT_TIER_NAMES[tier]}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          className="accent-foreground"
          checked={compare}
          onChange={(e) => onCompare(e.target.checked)}
        />
        Halo violet classique à côté, pour comparer
      </label>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Qualité
        </h3>
        <div role="radiogroup" aria-label="Qualité" className="grid grid-cols-3 gap-1">
          {ORB_QUALITIES.map((id) => (
            <Button
              key={id}
              role="radio"
              size="sm"
              variant={id === quality ? 'secondary' : 'ghost'}
              aria-checked={id === quality}
              data-quality={id}
              onClick={() => onQuality(id)}
            >
              {ORB_QUALITY_TIERS[id].name}
            </Button>
          ))}
        </div>
        <p data-slot="orb-stats" className="text-xs text-muted-foreground tabular-nums">
          {stats && on
            ? `${Math.round(stats.fps)} i/s · ${formatter.format(stats.scriptMs)} ms de script par image · ${formatter.format(Math.round(stats.pixels / 100) / 10)} k pixels · ${stats.particles} particules`
            : 'Allumez l’orbe pour mesurer son coût.'}
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Couleurs
        </h3>
        {ORB_COLOR_KEYS.map((key) => (
          <ColorField
            key={key}
            label={ORB_COLOR_NAMES[key]}
            value={hex[key]}
            onChange={(value) =>
              setOrbTuning({ ...config, colors: { ...config.colors, [key]: value } })
            }
          />
        ))}
      </section>

      {GROUPS.map((group) => (
        <section key={group.id} className="flex flex-col gap-3">
          <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {group.title}
          </h3>
          {ORB_FIELDS.filter((field) => field.group === group.id).map((field) => {
            const value = readOrbField(config, field)
            return (
              <Slider
                key={field.key}
                label={field.label}
                min={field.min}
                max={field.max}
                step={field.step}
                value={value}
                changed={value !== readOrbField(VORTEX_ORB, field)}
                onChange={(next) => setOrbTuning(writeOrbField(config, field, next))}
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
        <Button size="sm" variant="ghost" onClick={() => resetOrbTuning()}>
          <RotateCcw aria-hidden /> Réinitialiser
        </Button>
      </div>
    </div>
  )
}
