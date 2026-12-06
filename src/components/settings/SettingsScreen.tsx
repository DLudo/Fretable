import { useEffect, useState, type ReactNode } from 'react'
import { ArrowBigUp, Gauge, Keyboard, Piano, RotateCcw, Volume2, X } from 'lucide-react'

import { playNote, unlockAudio, updateSoundSettings, useSoundSettings } from '@/audio'
import { SubScreen } from '@/components/screen'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Kbd } from '@/components/ui/kbd'
import { Switch } from '@/components/ui/switch'
import {
  BOSS_SPEED,
  bossSpeedFromRatio,
  bossSpeedToRatio,
  bossTravelAt,
  clampBossSpeed,
  nudgeBossSpeed,
  setBossSpeed,
  useBossSpeed,
} from '@/game/boss'
import { BOSS_RULES, NOTATION } from '@/game/config'
import {
  bindableKey,
  findConflicts,
  isBlack,
  isDefaultBindings,
  keyHint,
  keyLabel,
} from '@/game/input/keymap'
import {
  midiNoteToPc,
  midiOctave,
  requestMidi,
  useMidi,
  type MidiSnapshot,
} from '@/game/input/midi'
import {
  bindNoteKey,
  resetKeyBindings,
  setShiftSharps,
  unbindNoteKey,
  updateMidiSettings,
  useKeyBindings,
  useMidiSettings,
} from '@/game/input/store'
import { NATURAL_PCS, noteName, type PitchClass } from '@/game/music/notes'
import { cn } from '@/lib/utils'

export interface SettingsScreenProps {
  onBack: () => void
}

const SHARP_PCS = [1, 3, 6, 8, 10] as const satisfies readonly PitchClass[]
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'OS'])

const name = (pc: PitchClass) => noteName(pc, NOTATION)

/**
 * Réglages du jeu : son, vitesse des notes du boss, touches du clavier
 * d'ordinateur attribuées aux notes, et clavier MIDI. Tout est retenu dans le navigateur.
 */
export function SettingsScreen({ onBack }: SettingsScreenProps): ReactNode {
  return (
    <SubScreen slot="settings-screen" title="Réglages" onBack={onBack}>
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <SoundSettingsCard />
        <BossSpeedCard />
        <KeyboardSettings />
        <MidiSettingsCard />
      </div>
    </SubScreen>
  )
}

/* ------------------------------------------------------------------------ */
/* Clavier d'ordinateur                                                     */
/* ------------------------------------------------------------------------ */

function KeyboardSettings(): ReactNode {
  const bindings = useKeyBindings()
  const [capturing, setCapturing] = useState<PitchClass | null>(null)
  const [notice, setNotice] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null)

  // Saisie d'une touche : écoutée en phase de capture, avant le reste de
  // l'écran (Échap annule la saisie au lieu de quitter les réglages).
  useEffect(() => {
    if (capturing === null) return
    const onKey = (event: KeyboardEvent) => {
      if (MODIFIERS.has(event.key)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.key === 'Escape') {
        setCapturing(null)
        setNotice(null)
        return
      }
      if (event.key === 'Tab') {
        setCapturing(null)
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey || !bindableKey(event.key)) {
        setNotice({
          tone: 'warn',
          text: `Cette touche est réservée (Entrée, Espace, Échap, Tab, raccourcis). Choisis-en une autre pour ${name(capturing)}.`,
        })
        return
      }
      const swapped = bindNoteKey(capturing, { key: event.key, code: event.code || undefined })
      const label = keyLabel(event.key.toLowerCase())
      setNotice(
        swapped
          ? {
              tone: 'warn',
              text: swapped.binding
                ? `${label} jouait déjà ${name(swapped.pc)} : ${name(swapped.pc)} prend l'ancienne touche de ${name(capturing)} (${keyLabel(swapped.binding.key)}).`
                : `${label} jouait déjà ${name(swapped.pc)}, qui n'a plus de touche.`,
            }
          : { tone: 'info', text: `${name(capturing)} se joue désormais avec ${label}.` },
      )
      setCapturing(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [capturing])

  const unboundNaturals = NATURAL_PCS.filter((pc) => !bindings.notes[pc])
  const conflicts = findConflicts(bindings)
  const isDefault = isDefaultBindings(bindings)

  const tile = (pc: PitchClass) => {
    const direct = bindings.notes[pc]
    const hint = keyHint(pc, bindings)
    const active = capturing === pc
    return (
      <li
        key={pc}
        data-slot="binding"
        data-capturing={active || undefined}
        className={cn(
          'relative flex flex-col items-center gap-1.5 rounded-lg border p-2 transition-colors',
          isBlack(pc) ? 'bg-muted/60' : 'bg-card',
          active && 'border-primary ring-2 ring-primary/40',
          !hint && !isBlack(pc) && 'border-destructive/60',
        )}
      >
        <span className="text-xs font-medium">{name(pc)}</span>
        <button
          type="button"
          aria-label={`Changer la touche de ${name(pc)} (actuellement ${hint ?? 'aucune'})`}
          aria-pressed={active}
          onClick={() => {
            setNotice(null)
            setCapturing(active ? null : pc)
          }}
          onBlur={() => active && setCapturing(null)}
          className="flex h-9 w-full min-w-10 items-center justify-center rounded-md border bg-background font-mono text-sm font-semibold outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {active ? (
            <span className="animate-pulse font-sans text-xs text-primary">…</span>
          ) : direct ? (
            keyLabel(direct.key)
          ) : hint ? (
            <span className="flex items-center text-muted-foreground">
              <ArrowBigUp aria-hidden className="size-3.5" strokeWidth={2.25} />
              {hint.slice(1)}
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </button>
        {direct && (
          <button
            type="button"
            aria-label={`Retirer la touche de ${name(pc)}`}
            onClick={() => {
              unbindNoteKey(pc)
              setNotice(
                isBlack(pc) && bindings.shiftSharps
                  ? { tone: 'info', text: `${name(pc)} se joue de nouveau avec Maj.` }
                  : { tone: 'warn', text: `${name(pc)} n'a plus de touche.` },
              )
            }}
            className="absolute -top-2 -right-2 grid size-5 place-items-center rounded-full border bg-background text-muted-foreground hover:text-foreground"
          >
            <X aria-hidden className="size-3" />
          </button>
        )}
      </li>
    )
  }

  return (
    <Card data-slot="keyboard-settings">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Keyboard aria-hidden className="size-4" />
          Clavier d'ordinateur
        </CardTitle>
        <CardDescription>
          Clique sur une note puis appuie sur la touche de ton choix. Une touche déjà prise est
          échangée entre les deux notes.
        </CardDescription>
        <CardAction>
          <Button
            variant="outline"
            size="sm"
            disabled={isDefault}
            onClick={() => {
              resetKeyBindings()
              setCapturing(null)
              setNotice({ tone: 'info', text: 'Touches par défaut rétablies.' })
            }}
          >
            <RotateCcw aria-hidden />
            Par défaut
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <section aria-label="Notes naturelles" className="flex flex-col gap-2">
          <h3 className="text-xs font-medium text-muted-foreground">Notes naturelles</h3>
          <ul className="grid grid-cols-7 gap-2">{NATURAL_PCS.map(tile)}</ul>
        </section>
        <section aria-label="Dièses" className="flex flex-col gap-2">
          <h3 className="text-xs font-medium text-muted-foreground">
            Dièses <span className="font-normal">(facultatif : une touche directe, sans Maj)</span>
          </h3>
          <ul className="grid grid-cols-5 gap-2 sm:mx-[7%]">{SHARP_PCS.map(tile)}</ul>
        </section>
        <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2.5">
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-medium">
              <Kbd className="mr-1">
                <ArrowBigUp aria-hidden className="size-3.5" strokeWidth={2.25} />
                Maj
              </Kbd>{' '}
              + touche d'une note joue son dièse
            </span>
            <span className="text-xs text-muted-foreground">
              Désactivé, seuls les dièses dotés d'une touche se jouent au clavier.
            </span>
          </span>
          <Switch checked={bindings.shiftSharps} onCheckedChange={setShiftSharps} />
        </label>
        <div aria-live="polite" className="flex min-h-5 flex-col gap-1 text-sm">
          {capturing !== null && (
            <p className="text-primary">
              Appuie sur la touche qui jouera {name(capturing)}… (<Kbd>Échap</Kbd> pour annuler)
            </p>
          )}
          {notice && (
            <p
              className={
                notice.tone === 'warn'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-muted-foreground'
              }
            >
              {notice.text}
            </p>
          )}
          {unboundNaturals.length > 0 && (
            <p className="text-destructive">
              Sans touche : {unboundNaturals.map(name).join(', ')}. Ces notes ne se joueront qu'à la
              souris, au toucher ou au clavier MIDI.
            </p>
          )}
          {conflicts.map(([a, b]) => (
            <p key={`${a}-${b}`} className="text-destructive">
              Conflit : {name(a)} et {name(b)} partagent la même touche.
            </p>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------------ */
/* Clavier MIDI                                                             */
/* ------------------------------------------------------------------------ */

function midiStatusText(
  midi: MidiSnapshot,
  deviceId: string,
): { tone: 'ok' | 'warn' | 'muted'; text: string } {
  switch (midi.status) {
    case 'unsupported':
      return {
        tone: 'warn',
        text: 'Ton navigateur ne prend pas en charge le MIDI. Essaie Chrome, Edge ou Firefox sur ordinateur.',
      }
    case 'idle':
    case 'pending':
      return { tone: 'muted', text: 'Autorisation en attente : accepte la demande du navigateur.' }
    case 'denied':
      return {
        tone: 'warn',
        text: "Accès au MIDI refusé. Autorise-le dans les permissions du site, puis réactive l'option.",
      }
    case 'ready': {
      const connected = midi.devices.filter((d) => d.connected)
      if (connected.length === 0)
        return {
          tone: 'warn',
          text: 'Aucun clavier détecté. Branche-le : il apparaîtra ici aussitôt.',
        }
      const chosen = midi.devices.find((d) => d.id === deviceId)
      if (deviceId !== 'all' && !chosen?.connected)
        return { tone: 'warn', text: 'Le clavier choisi est débranché.' }
      return {
        tone: 'ok',
        text:
          deviceId === 'all'
            ? `${connected.length} périphérique${connected.length > 1 ? 's' : ''} à l'écoute.`
            : `${chosen?.name} à l'écoute.`,
      }
    }
  }
}

function MidiSettingsCard(): ReactNode {
  const settings = useMidiSettings()
  const midi = useMidi()

  useEffect(() => {
    if (settings.enabled) void requestMidi()
  }, [settings.enabled])

  const status = midiStatusText(midi, settings.deviceId)
  const unsupported = midi.status === 'unsupported'
  const last = midi.last
  const lastPc = last ? midiNoteToPc(last.note) : null
  const knownDevice =
    settings.deviceId === 'all' || midi.devices.some((d) => d.id === settings.deviceId)

  return (
    <Card data-slot="midi-settings">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Piano aria-hidden className="size-4" />
          Clavier MIDI
        </CardTitle>
        <CardDescription>
          Joue avec un vrai clavier : chaque touche donne sa note, quelle que soit l'octave.
        </CardDescription>
        <CardAction>
          <Switch
            aria-label="Jouer avec un clavier MIDI"
            checked={settings.enabled && !unsupported}
            disabled={unsupported}
            onCheckedChange={(enabled) => {
              updateMidiSettings({ enabled })
              if (enabled) void requestMidi()
            }}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {(settings.enabled || unsupported) && (
          <p
            aria-live="polite"
            className={cn(
              'text-sm',
              status.tone === 'ok' && 'text-emerald-600 dark:text-emerald-400',
              status.tone === 'warn' && 'text-amber-600 dark:text-amber-400',
              status.tone === 'muted' && 'text-muted-foreground',
            )}
          >
            {status.text}
          </p>
        )}
        {settings.enabled && midi.status === 'ready' && (
          <>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium">Périphérique</span>
              <select
                value={knownDevice ? settings.deviceId : 'all'}
                onChange={(event) => updateMidiSettings({ deviceId: event.target.value })}
                className="h-9 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <option value="all">Tous les périphériques</option>
                {midi.devices.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.name}
                    {device.manufacturer ? ` (${device.manufacturer})` : ''}
                    {device.connected ? '' : ' (débranché)'}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Essai</span>
              <ol aria-hidden className="grid grid-cols-12 gap-1">
                {Array.from({ length: 12 }, (_, i) => i as PitchClass).map((pc) => (
                  <li
                    key={`${pc}-${pc === lastPc ? last?.at : 0}`}
                    className={cn(
                      'flex h-10 items-end justify-center rounded-sm border border-key-border pb-1 text-[10px] transition-colors',
                      pc === lastPc
                        ? 'animate-in bg-emerald-500 font-semibold text-white zoom-in-95'
                        : isBlack(pc)
                          ? 'bg-key-black text-key-black-foreground'
                          : 'bg-key-white text-key-white-foreground',
                    )}
                  >
                    {name(pc)}
                  </li>
                ))}
              </ol>
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {last && lastPc !== null
                  ? `Dernière note reçue : ${name(lastPc)}${midiOctave(last.note)} → le jeu entend « ${name(lastPc)} ».`
                  : 'Appuie sur une touche de ton clavier MIDI pour vérifier qu’elle arrive bien.'}
              </p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------------ */
/* Son                                                                      */
/* ------------------------------------------------------------------------ */

/** Phrase d'essai : quelques cases du manche, sur des cordes différentes. */
const SOUND_SAMPLE = [
  { midi: 45, stringIndex: 1, at: 0 },
  { midi: 52, stringIndex: 2, at: 220 },
  { midi: 57, stringIndex: 3, at: 440 },
  { midi: 62, stringIndex: 4, at: 660 },
  { midi: 66, stringIndex: 5, at: 880 },
] as const

function SoundSettingsCard(): ReactNode {
  const settings = useSoundSettings()
  const tryIt = () => {
    unlockAudio()
    SOUND_SAMPLE.forEach(({ midi, stringIndex, at }) =>
      window.setTimeout(() => playNote(midi, stringIndex), at + 60),
    )
  }
  return (
    <Card data-slot="sound-settings">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Volume2 aria-hidden className="size-4" />
          Son
        </CardTitle>
        <CardDescription>
          Chaque bonne réponse fait sonner la case trouvée ; une note fausse étouffe la corde.
        </CardDescription>
        <CardAction>
          <Switch
            aria-label="Activer le son"
            checked={settings.enabled}
            onCheckedChange={(enabled) => updateSoundSettings({ enabled })}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="flex items-center gap-3">
        <label className="flex flex-1 items-center gap-3 text-sm">
          <span className="font-medium">Volume</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            disabled={!settings.enabled}
            value={Math.round(settings.volume * 100)}
            onChange={(event) => updateSoundSettings({ volume: Number(event.target.value) / 100 })}
            className="flex-1 accent-foreground disabled:opacity-50"
          />
        </label>
        <Button variant="outline" size="sm" disabled={!settings.enabled} onClick={tryIt}>
          Essayer
        </Button>
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------------ */
/* Vitesse des notes du boss                                                */
/* ------------------------------------------------------------------------ */

/** Graduations secondaires du curseur (en pour cent). */
const SPEED_TICKS = [50, 200, 300, 400, 500] as const

/** Finesse de la course du curseur (positions de 0 à `SLIDER_STEPS`). */
const SLIDER_STEPS = 1000

/** Durée en secondes, à la française : « 6 s », « 1,5 s ». */
const seconds = (ms: number) =>
  `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`

function speedHint(percent: number): string {
  const travel = seconds(bossTravelAt(BOSS_RULES.travelMs, percent))
  if (percent === BOSS_SPEED.default)
    return `Allure de référence : une note met ${travel} à monter jusqu'à sa cible, à tous les paliers.`
  return `Une note met ${travel} à monter jusqu'à sa cible (${seconds(BOSS_RULES.travelMs)} à 100 %).`
}

function BossSpeedCard(): ReactNode {
  const { percent } = useBossSpeed()
  // Saisie manuelle : un brouillon libre, validé à Entrée ou en quittant le champ.
  const [draft, setDraft] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const isDefault = percent === BOSS_SPEED.default

  const commit = () => {
    if (draft === null) return
    const typed = Number(draft.replace(',', '.').replace('%', '').trim())
    const value = draft.trim() === '' ? null : clampBossSpeed(typed)
    setDraft(null)
    if (value === null) {
      setNotice(`Valeur illisible : saisis un nombre entre ${BOSS_SPEED.min} et ${BOSS_SPEED.max}.`)
      return
    }
    setNotice(
      Math.round(typed) === value
        ? null
        : `La vitesse va de ${BOSS_SPEED.min} à ${BOSS_SPEED.max} % : ramenée à ${value} %.`,
    )
    setBossSpeed(value)
  }

  return (
    <Card data-slot="boss-speed-settings">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gauge aria-hidden className="size-4" />
          Vitesse des notes du boss
        </CardTitle>
        <CardDescription>
          Règle la course des notes pendant les combats de boss : la même à tous les paliers, seule
          leur cadence s&apos;y resserre. Le repère au centre marque l&apos;allure de référence.
        </CardDescription>
        <CardAction>
          <Button
            variant="outline"
            size="sm"
            disabled={isDefault}
            onClick={() => {
              setBossSpeed(BOSS_SPEED.default)
              setDraft(null)
              setNotice(null)
            }}
          >
            <RotateCcw aria-hidden />
            Par défaut
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-4">
          <div className="relative flex-1 pt-1 pb-6">
            <input
              type="range"
              aria-label="Vitesse des notes du boss"
              aria-valuetext={`${percent} %`}
              // La course se règle en millièmes : sa moitié gauche va de 25 à 100 %,
              // sa moitié droite de 100 à 600 %, pour garder l'allure d'origine au centre.
              min={0}
              max={SLIDER_STEPS}
              step={1}
              value={Math.round(bossSpeedToRatio(percent) * SLIDER_STEPS)}
              onChange={(event) => {
                setDraft(null)
                setNotice(null)
                setBossSpeed(bossSpeedFromRatio(Number(event.target.value) / SLIDER_STEPS))
              }}
              onKeyDown={(event) => {
                const delta = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]
                if (!delta) return
                event.preventDefault()
                setDraft(null)
                setNotice(null)
                setBossSpeed(nudgeBossSpeed(percent, delta > 0 ? 1 : -1))
              }}
              className="relative z-10 w-full accent-foreground"
            />
            {/* Graduations discrètes, pour se repérer sur une course inégale. */}
            {SPEED_TICKS.map((tick) => (
              <span
                key={tick}
                aria-hidden
                className="pointer-events-none absolute top-1.5 bottom-6.5 w-px -translate-x-1/2 bg-muted-foreground/40"
                style={{ left: `${bossSpeedToRatio(tick) * 100}%` }}
              />
            ))}
            {/* Repère de l'allure de référence, au centre exact de la course. */}
            <span
              aria-hidden
              data-slot="boss-speed-marker"
              className="pointer-events-none absolute top-0 bottom-5 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-primary"
            />
            <span
              aria-hidden
              className={cn(
                'pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 text-[11px] font-semibold whitespace-nowrap',
                isDefault ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              ▲ 100 % · référence
            </span>
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-0 left-0 text-[11px] text-muted-foreground"
            >
              {BOSS_SPEED.min} %
            </span>
            <span
              aria-hidden
              className="pointer-events-none absolute right-0 bottom-0 text-[11px] text-muted-foreground"
            >
              {BOSS_SPEED.max} %
            </span>
          </div>
          <label className="flex items-center gap-1.5 text-sm">
            <span className="sr-only">Vitesse saisie à la main, en pour cent</span>
            <input
              type="text"
              inputMode="numeric"
              data-slot="boss-speed-input"
              value={draft ?? String(percent)}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commit()
                } else if (event.key === 'Escape' && draft !== null) {
                  event.preventDefault()
                  event.stopPropagation()
                  setDraft(null)
                } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  event.preventDefault()
                  setDraft(null)
                  setBossSpeed(percent + (event.key === 'ArrowUp' ? 1 : -1))
                }
              }}
              className="h-9 w-16 rounded-md border bg-background px-2 text-right font-mono text-sm tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            <span className="text-muted-foreground">%</span>
          </label>
        </div>
        <p aria-live="polite" className="min-h-5 text-sm">
          {notice ? (
            <span className="text-amber-600 dark:text-amber-400">{notice}</span>
          ) : (
            <span className="text-muted-foreground">{speedHint(percent)}</span>
          )}
        </p>
      </CardContent>
    </Card>
  )
}
