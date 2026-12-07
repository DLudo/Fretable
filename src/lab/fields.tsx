import { cn } from '@/lib/utils'

/* Champs de réglage partagés par les barres latérales du lab. */

const format = (value: number, step: number) =>
  step >= 1 ? String(Math.round(value)) : value.toFixed(2)

export function Slider({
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

export function ColorField({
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
