import { useEffect, useId, useMemo, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Minus, Play, Plus, RotateCcw, X } from 'lucide-react'

import { GAME_BACKDROP_CLASS } from '@/components/game/backdrop'
import { Fretboard, type FretboardGhost } from '@/components/game/fretboard'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Switch } from '@/components/ui/switch'
import { NOTATION } from '@/game/config'
import { createNeckLayout } from '@/game/fretboard/geometry'
import { isSharp, noteName, type PitchClass } from '@/game/music/notes'
import { STANDARD_TUNING } from '@/game/music/tuning'
import {
  ALL_PCS,
  allNotesFavored,
  DEFAULT_PRACTICE,
  PRACTICE_LIMITS,
  practiceBudgetMs,
  practiceIssue,
  practiceNotes,
  practicePositions,
  type PracticeSettings,
} from '@/game/training'
import { cn } from '@/lib/utils'
import { ease } from '@/theme/motion'

export interface PracticeSetupProps {
  settings: PracticeSettings
  onChange: (settings: PracticeSettings) => void
  /** « Lancer la séance » (ou Entrée), quand les réglages le permettent. */
  onLaunch: () => void
  /** Retour au Training camp (croix, ou touche Échap). */
  onBack: () => void
}

const PREVIEW_LAYOUT = createNeckLayout()

const SECONDS = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
const seconds = (ms: number) => `${SECONDS.format(ms / 1000)} s`
/** Durée arrondie à la dizaine de secondes (« 2 min 40 », « 50 s »). */
function roughly(ms: number): string {
  const total = Math.round(ms / 10_000) * 10
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  if (minutes === 0) return `${rest} s`
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest}`
}

/** Plages de cases toutes faites : tout le manche, puis les trois positions du jeu. */
const FRET_PRESETS = [
  { label: 'Tout le manche', min: 1, max: 12 },
  { label: '1 à 5', min: 1, max: 5 },
  { label: '5 à 8', min: 5, max: 8 },
  { label: '8 à 12', min: 8, max: 12 },
] as const

const toggle = <T,>(list: readonly T[], item: T): T[] =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item]

/**
 * La grande modale de Custom practice : le joueur compose sa séance (rythme,
 * notes, manche), l'aperçu du manche montre les cases au programme, puis il
 * la lance.
 */
export function PracticeSetup({
  settings,
  onChange,
  onLaunch,
  onBack,
}: PracticeSetupProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  const id = useId()
  const set = (patch: Partial<PracticeSettings>) => onChange({ ...settings, ...patch })
  const issue = practiceIssue(settings)
  const positions = useMemo(() => practicePositions(settings), [settings])
  const ghosts = useMemo<readonly FretboardGhost[]>(
    () =>
      positions.map(({ stringIndex, fret }) => ({
        key: `${stringIndex}:${fret}`,
        stringIndex,
        fret,
        tone: 'plain' as const,
      })),
    [positions],
  )
  const filtered = !allNotesFavored(settings)
  const shownNotes = settings.sharps ? ALL_PCS : ALL_PCS.filter((pc) => !isSharp(pc))
  const notes = practiceNotes(settings)

  // Échap referme la modale ; Entrée lance la séance, hors des contrôles qui la gèrent eux-mêmes.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return onBack()
      if (event.key !== 'Enter' || event.repeat) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest('button, input, [role="switch"]')) return
      if (!issue) onLaunch()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [issue, onBack, onLaunch])

  const lives =
    settings.lives === null
      ? 'sans limite d’erreurs'
      : `${settings.lives} vie${settings.lives > 1 ? 's' : ''}`

  return (
    <div
      data-slot="practice-setup"
      className={cn(GAME_BACKDROP_CLASS, 'flex h-dvh p-3 sm:p-5 short:p-2')}
    >
      <motion.section
        role="dialog"
        aria-modal
        aria-labelledby={`${id}-title`}
        className="m-auto flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-card/95 shadow-2xl backdrop-blur-md"
        initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.96, y: reduceMotion ? 0 : 10 }}
        animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.4, ease: ease.outQuart } }}
      >
        <header className="flex items-start gap-3 border-b border-border px-6 pt-5 pb-4 short:px-4 short:pt-3 short:pb-2">
          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium tracking-[0.18em] text-muted-foreground uppercase">
              Training camp · Custom practice
            </p>
            <h1 id={`${id}-title`} className="text-2xl font-bold tracking-tight short:text-lg">
              Compose ta séance
            </h1>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Retour au Training camp"
            title="Retour au Training camp"
            className="ml-auto text-muted-foreground"
            onClick={onBack}
          >
            <X aria-hidden />
          </Button>
        </header>

        <div className="grid min-h-0 flex-1 gap-x-8 gap-y-5 overflow-y-auto overscroll-contain px-6 py-5 md:grid-cols-2 short:gap-y-3 short:px-4 short:py-3">
          <Group title="Rythme" className="md:col-start-1 md:row-start-1">
            <Field
              label="Temps de réaction"
              hint="Par note : l’anneau vide, la note est manquée."
              value={<span className="tabular-nums">{seconds(settings.reactionMs)}</span>}
            >
              <input
                type="range"
                aria-label="Temps de réaction par note"
                aria-valuetext={seconds(settings.reactionMs)}
                min={PRACTICE_LIMITS.reactionMs.min}
                max={PRACTICE_LIMITS.reactionMs.max}
                step={PRACTICE_LIMITS.reactionMs.step}
                value={settings.reactionMs}
                onChange={(event) => set({ reactionMs: Number(event.target.value) })}
                className="h-2 w-full cursor-pointer accent-[var(--marker)]"
              />
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>Vif · {seconds(PRACTICE_LIMITS.reactionMs.min)}</span>
                <span>Posé · {seconds(PRACTICE_LIMITS.reactionMs.max)}</span>
              </div>
            </Field>
            <Field label="Longueur">
              <Chips label="Notes à trouver">
                {PRACTICE_LIMITS.counts.map((count) => (
                  <Chip
                    key={count}
                    pressed={settings.count === count}
                    onClick={() => set({ count })}
                  >
                    {count} notes
                  </Chip>
                ))}
              </Chips>
            </Field>
            <Field
              label="Vies"
              hint="Erreurs, notes manquées comprises, qui mettent fin à la séance."
            >
              <Chips label="Vies">
                {PRACTICE_LIMITS.lives.map((value) => (
                  <Chip
                    key={value ?? 'none'}
                    pressed={settings.lives === value}
                    onClick={() => set({ lives: value })}
                  >
                    {value === null ? 'Sans limite' : `${value} vie${value > 1 ? 's' : ''}`}
                  </Chip>
                ))}
              </Chips>
            </Field>
          </Group>

          <Group title="Notes" className="md:col-start-2 md:row-start-1">
            <Field label="Altérations">
              <Chips label="Altérations">
                <Chip pressed={!settings.sharps} onClick={() => set({ sharps: false })}>
                  Naturelles seulement
                </Chip>
                <Chip pressed={settings.sharps} onClick={() => set({ sharps: true })}>
                  Avec les dièses
                </Chip>
              </Chips>
            </Field>
            <Field
              label="Notes privilégiées"
              hint="Seules les notes allumées sont demandées."
              value={
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => set({ favored: ALL_PCS })}
                >
                  Toutes
                </button>
              }
            >
              <Chips label="Notes privilégiées" className="grid grid-cols-7 gap-1.5">
                {shownNotes.map((pc) => (
                  <NoteChip
                    key={pc}
                    pc={pc}
                    pressed={settings.favored.includes(pc)}
                    onClick={() => set({ favored: toggle(settings.favored, pc) })}
                  />
                ))}
              </Chips>
            </Field>
            <label className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background/40 px-3 py-2.5">
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Triades et parcours de gamme</span>
                <span className="text-xs text-muted-foreground">
                  {filtered
                    ? 'Écartés tant que des notes sont mises de côté.'
                    : 'Les bonus du jeu classique peuvent surgir.'}
                </span>
              </span>
              <Switch
                checked={settings.triads && !filtered}
                disabled={filtered}
                onCheckedChange={(triads) => set({ triads })}
              />
            </label>
          </Group>

          <Group title="Manche" className="md:col-start-2 md:row-start-2">
            <Field label="Cordes">
              <Chips label="Cordes">
                {STANDARD_TUNING.strings.map((string, index) => (
                  <Chip
                    key={string.name}
                    pressed={settings.strings.includes(index)}
                    onClick={() => set({ strings: toggle(settings.strings, index) })}
                  >
                    <span className="text-muted-foreground tabular-nums">{6 - index}</span>
                    {string.name}
                  </Chip>
                ))}
              </Chips>
            </Field>
            <Field label="Cases">
              <div className="flex flex-wrap items-center gap-2">
                <Chips label="Plages de cases">
                  {FRET_PRESETS.map((preset) => (
                    <Chip
                      key={preset.label}
                      pressed={
                        settings.frets.min === preset.min && settings.frets.max === preset.max
                      }
                      onClick={() => set({ frets: { min: preset.min, max: preset.max } })}
                    >
                      {preset.label}
                    </Chip>
                  ))}
                </Chips>
                <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  de
                  <Stepper
                    label="Première case"
                    value={settings.frets.min}
                    min={PRACTICE_LIMITS.frets.min}
                    max={settings.frets.max}
                    onChange={(min) => set({ frets: { ...settings.frets, min } })}
                  />
                  à
                  <Stepper
                    label="Dernière case"
                    value={settings.frets.max}
                    min={settings.frets.min}
                    max={PRACTICE_LIMITS.frets.max}
                    onChange={(max) => set({ frets: { ...settings.frets, max } })}
                  />
                </span>
              </div>
            </Field>
          </Group>

          <Group title="Aperçu" className="md:col-start-1 md:row-start-2 md:self-end">
            <div className="flex flex-col gap-1.5">
              <div aria-hidden className="w-full">
                <Fretboard layout={PREVIEW_LAYOUT} marker={null} ghosts={ghosts} />
              </div>
              <p className="text-center text-xs text-muted-foreground tabular-nums">
                {positions.length} case{positions.length > 1 ? 's' : ''} au programme ·{' '}
                {notes.length} note{notes.length > 1 ? 's' : ''} privilégiée
                {notes.length > 1 ? 's' : ''}
              </p>
            </div>
          </Group>
        </div>

        <footer className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-4 short:px-4 short:py-2">
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => onChange(DEFAULT_PRACTICE)}
          >
            <RotateCcw aria-hidden />
            Réinitialiser
          </Button>
          <p
            data-slot="practice-summary"
            role={issue ? 'alert' : undefined}
            className={cn(
              'min-w-0 flex-1 text-sm',
              issue ? 'font-medium text-feedback-error' : 'text-muted-foreground',
            )}
          >
            {issue ??
              `${settings.count} notes, ${seconds(settings.reactionMs)} chacune, ${lives} · environ ${roughly(practiceBudgetMs(settings))} à cette allure.`}
          </p>
          <span className="text-xs text-muted-foreground pointer-coarse:hidden short:hidden">
            <Kbd>Entrée</Kbd>
          </span>
          <Button
            size="lg"
            data-slot="practice-launch"
            disabled={issue !== null}
            onClick={onLaunch}
          >
            <Play aria-hidden />
            Lancer la séance
          </Button>
        </footer>
      </motion.section>
    </div>
  )
}

/** Un groupe de réglages, titré. */
function Group({
  title,
  className,
  children,
}: {
  title: string
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('flex flex-col gap-4 short:gap-2.5', className)}>
      <h2 className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** Un réglage : son libellé (et sa valeur à droite), le contrôle, une précision. */
function Field({
  label,
  hint,
  value,
  className,
  children,
}: {
  label: string
  hint?: string
  value?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('flex flex-col gap-2 short:gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{label}</span>
        {value && <span className="text-sm font-semibold">{value}</span>}
      </div>
      {children}
      {hint && <p className="text-xs text-muted-foreground short:hidden">{hint}</p>}
    </div>
  )
}

function Chips({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-1.5', className)}>
      {children}
    </div>
  )
}

/** Un choix à bascule (`aria-pressed`) : allumé, il prend le blanc du repère. */
function Chip({
  pressed,
  onClick,
  children,
  className,
}: {
  pressed: boolean
  onClick: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center justify-center gap-1.5 rounded-md border px-2.5 text-sm font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-200 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 short:h-7 short:text-xs',
        pressed
          ? 'border-marker bg-marker text-background'
          : 'border-border bg-background/40 text-muted-foreground hover:border-foreground/40 hover:text-foreground',
        className,
      )}
    >
      {children}
    </button>
  )
}

function NoteChip({
  pc,
  pressed,
  onClick,
}: {
  pc: PitchClass
  pressed: boolean
  onClick: () => void
}) {
  return (
    <Chip pressed={pressed} onClick={onClick} className="px-1">
      {noteName(pc, NOTATION)}
    </Chip>
  )
}

/** Un nombre de cases, ajusté d'un cran. */
function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <span
      role="group"
      aria-label={label}
      className="inline-flex h-8 items-center rounded-md border border-border bg-background/40 short:h-7"
    >
      <button
        type="button"
        aria-label={`${label} : une de moins`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        className="flex h-full w-7 items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-35"
      >
        <Minus aria-hidden className="size-3.5" />
      </button>
      <output
        aria-live="polite"
        className="w-6 text-center text-sm font-semibold text-foreground tabular-nums"
      >
        {value}
      </output>
      <button
        type="button"
        aria-label={`${label} : une de plus`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        className="flex h-full w-7 items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-35"
      >
        <Plus aria-hidden className="size-3.5" />
      </button>
    </span>
  )
}
