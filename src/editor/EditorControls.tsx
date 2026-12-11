import { useState, type ReactNode } from 'react'
import {
  AudioLines,
  FileMusic,
  Pause,
  Play,
  SkipBack,
  Sparkles,
  Trash2,
  TriangleAlert,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Switch } from '@/components/ui/switch'
import { CONSUMABLES, itemInfo, type ConsumableId } from '@/game/items/catalog'
import { noteName } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING, stringNumber } from '@/game/music/tuning'
import {
  AUTO_LEVELS,
  BOSS_HITS,
  chordLabel,
  chordAt,
  formatPosition,
  regularCount,
  SONG_PPQ,
  SUBDIVISIONS,
  type AutoLevel,
  type BossSong,
  type SongIssue,
  type SongNote,
  type Subdivision,
} from '@/game/song'
import { cn } from '@/lib/utils'
import { ZOOM } from './config'
import { FileZone } from './FileZone'

/** État d'une zone de fichier : lecture en cours, dernier refus. */
export interface ZoneState {
  busy: boolean
  error: string | null
}

export interface EditorControlsProps {
  song: BossSong
  cursor: number
  midi: ZoneState & { onFile: (file: File) => void; onClear: () => void }
  audio: ZoneState & {
    /** Bande chargée dans la page (sa durée, en ms), ou `null`. */
    loadedMs: number | null
    onFile: (file: File) => void
    onClear: () => void
  }
  /** Mode « auto » : écrit la boucle au rythme d'un niveau. */
  onAuto: (level: AutoLevel) => void
  /** Dernier niveau appliqué, ou `null`. */
  autoLevel: number | null
  subdivision: Subdivision
  onSubdivision: (subdivision: Subdivision) => void
  pxPerBeat: number
  onZoom: (pxPerBeat: number) => void
  playing: boolean
  onPlay: () => void
  onRewind: () => void
  bonus: boolean
  onBonus: (bonus: boolean) => void
  activeNote: SongNote | null
  /** Notes sélectionnées (cadre ou Maj + clic), et leurs gestes groupés. */
  selection: {
    count: number
    bonus: number
    onBonus: (bonus: boolean) => void
    onDelete: () => void
    onClear: () => void
  }
  onLoot: (loot: ConsumableId | null) => void
  showPiano: boolean
  onPiano: (show: boolean) => void
  issues: readonly SongIssue[]
  onJump: (tick: number) => void
  /** Touches des notes, dans l'ordre Do → Si (« Q S D J K L M »). */
  noteKeys: string
}

const formatDuration = (ms: number) => {
  const total = Math.round(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return minutes > 0 ? `${minutes} min ${String(seconds).padStart(2, '0')} s` : `${seconds} s`
}

/** Longueur d'un maintien, en temps : « 2 temps », « 1 temps ½ ». */
const formatBeats = (ticks: number) => {
  const beats = ticks / SONG_PPQ
  const whole = Math.floor(beats)
  const rest = beats - whole
  const fraction =
    Math.abs(rest - 0.5) < 1e-6
      ? '½'
      : Math.abs(rest - 0.25) < 1e-6
        ? '¼'
        : Math.abs(rest - 0.75) < 1e-6
          ? '¾'
          : rest > 1e-6
            ? `+${Math.round(rest * 100) / 100}`
            : ''
  if (whole === 0) return `${fraction || '0'} temps`
  return `${whole} temps${fraction ? ` ${fraction}` : ''}`
}

/**
 * Vue de contrôles de l'éditeur : les deux fichiers du morceau (MIDI et bande
 * audio), la grille (tempo, subdivision, échelle, lecture), la note de la
 * ligne (bonus, butin) et les vérifications.
 */
export function EditorControls(props: EditorControlsProps) {
  const { song, midi, audio, activeNote } = props
  const backing = song.backing
  const loopBars =
    backing?.loop &&
    `boucle mes. ${backing.loop.start / (song.beatsPerBar * SONG_PPQ) + 1} → ${backing.loop.end / (song.beatsPerBar * SONG_PPQ) + 1}`
  const currentChord = backing ? chordAt(backing.chords, props.cursor) : null
  const boss = regularCount(song)
  return (
    <div
      data-slot="editor-controls"
      className="grid shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1.15fr)] gap-3 border-t bg-background px-4 pt-3 pb-2"
    >
      <FileZone
        title="Fichier MIDI"
        icon={<FileMusic />}
        accept=".mid,.midi,audio/midi,audio/x-midi"
        hint="Dépose le MIDI du morceau : son tempo cale la grille de subdivision. Accords (piste CHORDS), gammes (KEY:) et boucle (LOOP_START, LOOP_END) sont lus aussi."
        fileName={backing?.fileName ?? null}
        details={
          backing && (
            <>
              {backing.chords.length} accord{backing.chords.length > 1 ? 's' : ''}
              {loopBars ? ` · ${loopBars}` : ''}
              {backing.keys[0] ? ` · ${backing.keys[0].text}` : ''}
              {backing.tempoChanges && (
                <span className="mt-1 flex items-center gap-1 text-assist">
                  <TriangleAlert className="size-3" aria-hidden />
                  Le tempo change en cours de route : seul le premier compte.
                </span>
              )}
            </>
          )
        }
        error={midi.error}
        busy={midi.busy}
        onFile={midi.onFile}
        onClear={midi.onClear}
        extra={
          <AutoPanel
            disabled={!backing || backing.chords.length === 0}
            current={props.autoLevel}
            onAuto={props.onAuto}
          />
        }
      />

      <FileZone
        title="Bande audio"
        icon={<AudioLines />}
        accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a"
        hint="Dépose la piste du boss, synchrone du MIDI (même départ) : elle joue pendant la lecture et l'essai en jeu."
        fileName={song.audio?.fileName ?? null}
        details={
          song.audio &&
          (audio.loadedMs !== null ? (
            formatDuration(audio.loadedMs)
          ) : audio.busy ? (
            'Chargement…'
          ) : (
            <span className="text-assist">
              Fichier absent de ce navigateur : dépose-le à nouveau.
            </span>
          ))
        }
        error={audio.error}
        busy={audio.busy}
        onFile={audio.onFile}
        onClear={audio.onClear}
      />

      <Section title="Grille">
        <div className="flex items-baseline gap-2">
          <span
            data-slot="editor-tempo"
            className="text-2xl font-semibold tabular-nums"
            title="Tempo tiré du MIDI, à titre informatif"
          >
            {Math.round(song.bpm * 100) / 100}
          </span>
          <span className="text-sm text-muted-foreground">
            BPM · {song.beatsPerBar}/4 · {backing ? 'tiré du MIDI' : 'par défaut, sans MIDI'}
          </span>
        </div>
        <div role="radiogroup" aria-label="Subdivision" className="grid grid-cols-6 gap-1">
          {SUBDIVISIONS.map((subdivision) => (
            <Button
              key={subdivision.id}
              role="radio"
              aria-checked={subdivision.id === props.subdivision.id}
              size="sm"
              variant={subdivision.id === props.subdivision.id ? 'secondary' : 'ghost'}
              className="h-7 px-1 font-mono text-xs"
              onClick={(event) => {
                event.currentTarget.blur()
                props.onSubdivision(subdivision)
              }}
            >
              {subdivision.label}
            </Button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Échelle
          <input
            type="range"
            className="flex-1 accent-foreground"
            min={ZOOM.min}
            max={ZOOM.max}
            value={props.pxPerBeat}
            onChange={(event) => props.onZoom(Number(event.target.value))}
            onPointerUp={(event) => event.currentTarget.blur()}
          />
        </label>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={props.playing ? 'secondary' : 'default'}
            onClick={(event) => {
              event.currentTarget.blur()
              props.onPlay()
            }}
          >
            {props.playing ? <Pause /> : <Play />}
            {props.playing ? 'Pause' : 'Lecture'}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label="Revenir au début"
            onClick={(event) => {
              event.currentTarget.blur()
              props.onRewind()
            }}
          >
            <SkipBack />
          </Button>
          <span className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">
            {formatPosition(song, props.cursor, props.subdivision.ticks)}
            {currentChord ? ` · ${chordLabel(currentChord)}` : ''}
          </span>
        </div>
      </Section>

      <Section title="Note">
        <label className="flex items-start gap-2.5 text-sm">
          <Switch
            className="mt-0.5"
            checked={props.bonus}
            onCheckedChange={props.onBonus}
            onPointerUp={(event) => event.currentTarget.blur()}
          />
          <span>
            Notes bonus
            <span className="block text-xs text-muted-foreground">
              Les notes écrites désormais sont bonus : jaunes, triples, sans effet sur la vie.
            </span>
          </span>
        </label>
        {props.selection.count > 0 ? (
          <SelectionPanel {...props.selection} />
        ) : (
          <div
            data-slot="editor-active-note"
            className="rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs"
          >
            {activeNote ? (
              describeNote(activeNote)
            ) : (
              <span className="text-muted-foreground">Aucune note sur cette ligne.</span>
            )}
          </div>
        )}
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Consommable porté par la note
          <select
            data-slot="editor-loot"
            value={activeNote?.loot ?? ''}
            disabled={!activeNote || activeNote.bonus === true}
            onChange={(event) => props.onLoot((event.target.value || null) as ConsumableId | null)}
            className="h-8 rounded-md border bg-background px-2 text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
          >
            <option value="">Aucun</option>
            {CONSUMABLES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          {activeNote?.bonus && <span>Une note bonus ne porte pas de butin.</span>}
        </label>
        <label className="mt-auto flex items-center gap-2.5 text-sm">
          <Switch
            checked={props.showPiano}
            onCheckedChange={props.onPiano}
            onPointerUp={(event) => event.currentTarget.blur()}
          />
          Petit clavier
        </label>
      </Section>

      <Section title="Vérifications">
        <p className="text-xs text-muted-foreground">
          {song.notes.length} note{song.notes.length > 1 ? 's' : ''} · {boss} du boss
          {boss < BOSS_HITS ? ` (il en encaisse ${BOSS_HITS} : la boucle se répète)` : ''}
        </p>
        <ul
          data-slot="editor-issues"
          className="-mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1 text-xs"
        >
          {props.issues.length === 0 ? (
            <li className="text-muted-foreground">Rien à signaler.</li>
          ) : (
            props.issues.map((issue, i) => (
              <li key={i}>
                <button
                  type="button"
                  disabled={issue.tick === null}
                  onClick={(event) => {
                    event.currentTarget.blur()
                    if (issue.tick !== null) props.onJump(issue.tick)
                  }}
                  className={cn(
                    'w-full rounded px-1.5 py-1 text-left leading-snug enabled:hover:bg-muted',
                    issue.level === 'error'
                      ? 'text-destructive'
                      : issue.level === 'warning'
                        ? 'text-assist'
                        : 'text-muted-foreground',
                  )}
                >
                  {issue.tick !== null && (
                    <span className="mr-1 font-mono tabular-nums opacity-80">
                      {formatPosition(song, issue.tick, props.subdivision.ticks)}
                    </span>
                  )}
                  {issue.text}
                </button>
              </li>
            ))
          )}
        </ul>
      </Section>

      <p
        data-slot="editor-shortcuts"
        className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground"
      >
        <Shortcut keys={props.noteKeys}>écrire</Shortcut>
        <Shortcut keys="Maj">dièse</Shortcut>
        <Shortcut keys="↑ ↓">une ligne</Shortcut>
        <Shortcut keys="molette">défiler</Shortcut>
        <Shortcut keys="note tenue + ↓">maintien</Shortcut>
        <Shortcut keys="← →">autre case</Shortcut>
        <Shortcut keys="Suppr">effacer</Shortcut>
        <Shortcut keys="glisser">sélectionner</Shortcut>
        <Shortcut keys="Ctrl C V">copier, coller</Shortcut>
        <Shortcut keys="Alt ↑ ↓">déplacer</Shortcut>
        <Shortcut keys="Espace">lecture</Shortcut>
        <Shortcut keys="Ctrl Z">annuler</Shortcut>
        <Shortcut keys="Ctrl molette">échelle</Shortcut>
      </p>
    </div>
  )
}

/**
 * Mode « auto » : six niveaux, des rondes aux croches. Chacun réécrit la
 * boucle du MIDI (Ctrl Z rend la précédente), si bien qu'on peut les comparer.
 */
function AutoPanel({
  disabled,
  current,
  onAuto,
}: {
  disabled: boolean
  current: number | null
  onAuto: (level: AutoLevel) => void
}) {
  const [hovered, setHovered] = useState<AutoLevel | null>(null)
  const shown = hovered ?? AUTO_LEVELS.find((level) => level.level === current) ?? null
  return (
    <div
      data-slot="editor-auto"
      className="flex flex-col gap-1.5 rounded-md border bg-muted/30 p-2 text-xs"
    >
      <span className="flex items-center gap-1.5 font-medium [&_svg]:size-3.5">
        <Sparkles aria-hidden />
        Auto · niveau
      </span>
      <div role="group" aria-label="Niveau du mode auto" className="grid grid-cols-6 gap-1">
        {AUTO_LEVELS.map((level) => (
          <Button
            key={level.level}
            size="sm"
            variant={level.level === current ? 'secondary' : 'outline'}
            aria-pressed={level.level === current}
            disabled={disabled}
            title={`Niveau ${level.level} : ${level.description.toLowerCase()}`}
            className="h-7 px-0 font-mono text-xs"
            onPointerEnter={() => setHovered(level)}
            onPointerLeave={() => setHovered(null)}
            onClick={(event) => {
              event.currentTarget.blur()
              onAuto(level)
            }}
          >
            {level.level}
          </Button>
        ))}
      </div>
      <span className="leading-snug text-muted-foreground">
        {disabled
          ? 'Il faut un MIDI avec une grille d’accords.'
          : shown
            ? `${shown.description}, d’après les accords. Remplace les notes de la boucle.`
            : 'Écrit la boucle d’après les accords, en remplaçant ses notes.'}
      </span>
    </div>
  )
}

/** Notes sélectionnées : leur nombre, et ce qu'on peut leur faire d'un coup. */
function SelectionPanel({
  count,
  bonus,
  onBonus,
  onDelete,
  onClear,
}: EditorControlsProps['selection']) {
  return (
    <div
      data-slot="editor-selection"
      className="flex flex-col gap-1.5 rounded-md border border-combo/60 bg-combo/10 px-2.5 py-1.5 text-xs"
    >
      <span>
        <strong className="font-semibold">
          {count} note{count > 1 ? 's' : ''} sélectionnée{count > 1 ? 's' : ''}
        </strong>
        {bonus > 0 ? ` · ${bonus} bonus` : ''}
      </span>
      <div className="flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="outline"
          className="h-6 px-2 text-xs"
          onClick={(event) => {
            event.currentTarget.blur()
            onBonus(bonus < count)
          }}
        >
          {bonus < count ? 'Rendre bonus' : 'Rendre ordinaires'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-6 px-2 text-xs"
          onClick={(event) => {
            event.currentTarget.blur()
            onDelete()
          }}
        >
          <Trash2 />
          Effacer
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-xs"
          onClick={(event) => {
            event.currentTarget.blur()
            onClear()
          }}
        >
          Désélectionner
        </Button>
      </div>
    </div>
  )
}

function describeNote(note: SongNote) {
  const pc = pitchClassAt(STANDARD_TUNING, note.stringIndex, note.fret)
  return (
    <span>
      <strong className="font-semibold">{noteName(pc)}</strong> · corde{' '}
      {stringNumber(STANDARD_TUNING, note.stringIndex)}, case {note.fret}
      {note.bonus ? ' · bonus' : ''}
      {note.holdTicks ? ` · tenue ${formatBeats(note.holdTicks)}` : ''}
      {note.loot ? ` · ${itemInfo(note.loot).name}` : ''}
    </span>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-2 rounded-lg border p-3">
      <h2 className="text-sm font-medium">{title}</h2>
      {children}
    </section>
  )
}

function Shortcut({ keys, children }: { keys: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Kbd>{keys}</Kbd>
      {children}
    </span>
  )
}
