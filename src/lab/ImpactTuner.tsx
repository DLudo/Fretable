import { useState } from 'react'
import { Check, Copy, Play, RotateCcw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DEFAULT_IMPACT_TUNING,
  EASE_NAMES,
  IMPACT_EASES,
  IMPACT_FPS_CHOICES,
  setImpactFps,
  useImpactFps,
  HIT_TIER_NAMES,
  HIT_TIER_THRESHOLDS,
  HIT_TIERS,
  replaceImpactTuning,
  resetImpactTuning,
  setForcedVariant,
  setTierTuning,
  TUNING_RANGES,
  useForcedVariant,
  useImpactTuning,
  VARIANT_RANGES,
  type HitTier,
  type ImpactEase,
  type ImpactTierTuning,
  type ImpactVariant,
} from '@/effects/impact'
import { cn } from '@/lib/utils'
import { tuningAsCode } from './impact-tuning'

/**
 * Barre latérale du lab : règle à la main chaque palier de l'impact de frappe
 * (couleurs, vitesse, complexité, formes) et ses trois variations. Les
 * réglages s'appliquent aussitôt, au lab comme au jeu, et restent dans le
 * navigateur ; « Copier pour le code » donne de quoi les reporter dans
 * `src/effects/impact/config.ts`.
 */

const TIER_REACTION_LABEL: Record<HitTier, string> = {
  spark: `≥ ${HIT_TIER_THRESHOLDS.slash / 1000} s`,
  slash: `< ${HIT_TIER_THRESHOLDS.slash / 1000} s`,
  nova: `< ${HIT_TIER_THRESHOLDS.nova / 1000} s`,
  surge: `≤ ${HIT_TIER_THRESHOLDS.surge / 1000} s`,
}

type RangeKey = keyof typeof TUNING_RANGES
/** Réglages de l'animation, regroupés à part des formes. */
const MOTION_KEYS: RangeKey[] = ['speed', 'overshoot', 'growthSpan', 'fadeCurve', 'motionBlur']
const SHAPE_KEYS = (Object.keys(TUNING_RANGES) as RangeKey[]).filter(
  (key) => !MOTION_KEYS.includes(key),
)

const format = (value: number, step: number) =>
  step >= 1 ? String(Math.round(value)) : value.toFixed(2)

function Slider({
  label,
  value,
  min,
  max,
  step,
  changed,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  changed: boolean
  onChange: (value: number) => void
}) {
  return (
    <label className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 text-xs">
      <span className={cn(changed && 'font-medium text-foreground')}>{label}</span>
      <span className="text-muted-foreground tabular-nums">{format(value, step)}</span>
      <input
        type="range"
        className="col-span-2 accent-foreground"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs">
      {label}
      <span className="flex items-center gap-2">
        <span className="font-mono text-muted-foreground">{value}</span>
        <input
          type="color"
          className="h-7 w-9 cursor-pointer rounded border bg-transparent"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
    </label>
  )
}

export interface ImpactTunerProps {
  /** Joue une frappe du palier, avec la variation choisie. */
  onPlay: (tier: HitTier) => void
  /** Enchaîne les quatre paliers, du plus lent au critique. */
  onLadder: () => void
  disabled?: boolean
}

export function ImpactTuner({ onPlay, onLadder, disabled }: ImpactTunerProps) {
  const tuning = useImpactTuning()
  const forced = useForcedVariant()
  const fps = useImpactFps()
  const [tier, setTier] = useState<HitTier>('surge')
  const [copied, setCopied] = useState(false)
  const current = tuning[tier]
  const defaults = DEFAULT_IMPACT_TUNING[tier]

  const update = (patch: Partial<ImpactTierTuning>) => setTierTuning(tier, { ...current, ...patch })
  const updateVariant = (index: number, patch: Partial<ImpactVariant>) => {
    const variants = current.variants.map((v, i) =>
      i === index ? { ...v, ...patch } : v,
    ) as ImpactTierTuning['variants']
    update({ variants })
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(tuningAsCode(tuning, fps))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      window.prompt('Réglages à copier', JSON.stringify(tuning))
    }
  }

  const paste = async () => {
    try {
      replaceImpactTuning(JSON.parse(await navigator.clipboard.readText()))
    } catch {
      const raw = window.prompt('Collez des réglages (JSON)')
      if (raw) replaceImpactTuning(JSON.parse(raw))
    }
  }

  return (
    <aside
      data-slot="impact-tuner"
      className="flex flex-col gap-4 rounded-xl border bg-card p-4 text-sm lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto"
    >
      <div>
        <h2 className="font-semibold">Impacts de frappe</h2>
        <p className="text-xs text-muted-foreground">
          Réglages appliqués aussitôt, ici et en jeu, et gardés dans ce navigateur.
        </p>
      </div>

      <label className="flex items-center justify-between gap-2 text-xs">
        <span className={cn(fps !== 0 && 'font-medium text-foreground')}>
          Cadence (tous les impacts)
        </span>
        <select
          data-slot="impact-fps"
          className="rounded-md border bg-background px-2 py-1"
          value={fps}
          onChange={(e) => setImpactFps(Number(e.target.value))}
        >
          {IMPACT_FPS_CHOICES.map((value) => (
            <option key={value} value={value}>
              {value === 0 ? "Celle de l'écran" : `${value} i/s`}
            </option>
          ))}
        </select>
      </label>

      <div role="tablist" aria-label="Palier" className="grid grid-cols-2 gap-1">
        {HIT_TIERS.map((id) => (
          <Button
            key={id}
            role="tab"
            size="sm"
            variant={id === tier ? 'secondary' : 'ghost'}
            aria-selected={id === tier}
            data-tier={id}
            className="h-auto flex-col items-start gap-0 py-1.5"
            onClick={() => setTier(id)}
          >
            <span className="flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-full"
                style={{ background: tuning[id].color }}
                aria-hidden
              />
              {HIT_TIER_NAMES[id].split(' (')[0]}
            </span>
            <span className="text-[0.7rem] text-muted-foreground tabular-nums">
              {TIER_REACTION_LABEL[id]}
            </span>
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-xs text-muted-foreground">Variation</span>
        {[null, 0, 1, 2].map((v) => (
          <Button
            key={String(v)}
            size="sm"
            variant={forced === v ? 'secondary' : 'ghost'}
            aria-pressed={forced === v}
            onClick={() => setForcedVariant(v)}
          >
            {v === null ? 'Hasard' : v + 1}
          </Button>
        ))}
      </div>

      <div className="flex gap-2">
        <Button size="sm" className="flex-1" disabled={disabled} onClick={() => onPlay(tier)}>
          <Play aria-hidden /> Jouer
        </Button>
        <Button size="sm" variant="outline" disabled={disabled} onClick={onLadder}>
          Lent → critique
        </Button>
      </div>

      <section className="flex flex-col gap-3">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Couleurs
        </h3>
        <ColorField
          label="Principale"
          value={current.color}
          onChange={(color) => update({ color })}
        />
        <ColorField
          label="Cœur et flash"
          value={current.core}
          onChange={(core) => update({ core })}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Palier
        </h3>
        {SHAPE_KEYS.map((key) => {
          const range = TUNING_RANGES[key]
          return (
            <Slider
              key={key}
              {...range}
              value={current[key]}
              changed={current[key] !== defaults[key]}
              onChange={(value) => update({ [key]: value })}
            />
          )
        })}
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Animation
        </h3>
        <label className="flex items-center justify-between gap-2 text-xs">
          <span className={cn(current.ease !== defaults.ease && 'font-medium text-foreground')}>
            Courbe de croissance
          </span>
          <select
            data-slot="impact-ease"
            className="rounded-md border bg-background px-2 py-1"
            value={current.ease}
            onChange={(e) => update({ ease: e.target.value as ImpactEase })}
          >
            {IMPACT_EASES.map((id) => (
              <option key={id} value={id}>
                {EASE_NAMES[id]}
              </option>
            ))}
          </select>
        </label>
        {MOTION_KEYS.map((key) => {
          const range = TUNING_RANGES[key]
          return (
            <Slider
              key={key}
              {...range}
              value={current[key]}
              changed={current[key] !== defaults[key]}
              onChange={(value) => update({ [key]: value })}
            />
          )
        })}
        <p className="text-xs text-muted-foreground">
          Croissance à 0 : les formes éclatent puis se figent. À 1 : elles grandissent jusqu'au bout
          de leur fondu.
        </p>
      </section>

      {forced !== null && (
        <section className="flex flex-col gap-3">
          <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Variation {forced + 1}
          </h3>
          {(Object.keys(VARIANT_RANGES) as (keyof ImpactVariant)[]).map((key) => {
            const range = VARIANT_RANGES[key]
            const value = current.variants[forced][key]
            return (
              <Slider
                key={key}
                {...range}
                value={value}
                changed={value !== defaults.variants[forced][key]}
                onChange={(next) => updateVariant(forced, { [key]: next })}
              />
            )
          })}
        </section>
      )}
      {forced === null && (
        <p className="text-xs text-muted-foreground">
          Choisissez une variation (1, 2 ou 3) pour régler ses écarts : longueur des traits, taille
          des anneaux, dispersion, branches, rotation.
        </p>
      )}

      <div className="mt-auto flex flex-wrap gap-2 border-t pt-3">
        <Button size="sm" variant="secondary" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? 'Copié' : 'Copier pour le code'}
        </Button>
        <Button size="sm" variant="ghost" onClick={paste}>
          Coller
        </Button>
        <Button size="sm" variant="ghost" onClick={() => resetImpactTuning(tier)}>
          <RotateCcw aria-hidden /> Palier
        </Button>
        <Button size="sm" variant="ghost" onClick={() => resetImpactTuning()}>
          <RotateCcw aria-hidden /> Tout
        </Button>
      </div>
    </aside>
  )
}
