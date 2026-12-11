import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, Download, Redo2, RotateCcw, Skull, Upload, Undo2 } from 'lucide-react'

import { playNote, unlockAudio } from '@/audio'
import { BossScreen } from '@/components/game/boss'
import { Piano } from '@/components/game/piano'
import { Button } from '@/components/ui/button'
import { BOSS_RULES } from '@/game/config'
import { keyLabel, resolveKey } from '@/game/input/keymap'
import { readKeyBindings, useKeyBindings } from '@/game/input/store'
import { tierLabel, WORLDS } from '@/game/levels/levels'
import { NATURAL_PCS, type PitchClass } from '@/game/music/notes'
import { midiAt, STANDARD_TUNING } from '@/game/music/tuning'
import {
  autoFill,
  barTicks,
  copyNotes,
  cyclePosition,
  DEFAULT_SUBDIVISION,
  EMPTY_SONG,
  holdUntil,
  MidiFileError,
  moveNotes,
  noteAtTick,
  noteBefore,
  parseSong,
  pasteNotes,
  placeNote,
  readSongMidi,
  removeNoteAt,
  removeNotes,
  serializeSong,
  setNoteLoot,
  setNotesBonus,
  snapDown,
  snapNearest,
  songIssues,
  songWorld,
  updateNote,
  withMidiTiming,
  writeNote,
  type BossSong,
  type NoteClip,
  type Position,
  SONG_PPQ,
} from '@/game/song'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { isHandheld } from '@/lib/touch'
import { clearAudio, saveAudio } from './audio-store'
import { BossSpeedControl } from './BossSpeedControl'
import { ZOOM } from './config'
import { EditorControls, type ZoneState } from './EditorControls'
import { EditorStage, type SelectMode } from './EditorStage'
import { useSongAudio } from './useSongAudio'
import { usePlayback } from './usePlayback'
import { useSongHistory } from './useSongHistory'

/** Molette : une mesure de défilement pour ce nombre de pixels (balayage large). */
const WHEEL_PX_PER_BAR = 120
/** Délai pour confirmer « Tout réinitialiser » d'un second appui (ms). */
const RESET_CONFIRM_MS = 3000

const NO_SELECTION: ReadonlySet<number> = new Set()

/**
 * Longueur d'un bloc collé, pour que le curseur passe juste après lui et
 * qu'un nouveau collage le répète : des mesures entières dès qu'il dépasse
 * un temps, sinon un temps.
 */
function clipLength(clip: NoteClip, bar: number): number {
  const span = Math.max(1, ...clip.map((note) => note.tick + (note.holdTicks ?? 0) + 1))
  const unit = span > SONG_PPQ ? bar : SONG_PPQ
  return Math.ceil(span / unit) * unit
}

/** Note tenue en cours d'écriture : touche (ou piano) encore enfoncée. */
interface Holding {
  source: string
  id: number
  start: number
  /** Écrite pendant la lecture : son maintien se mesure au relâchement. */
  live: boolean
}

const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

const fileSlug = (title: string) =>
  title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'morceau'

/**
 * Éditeur de morceaux de boss (`?editor`) : un outil de bureau, au clavier,
 * pour écrire à la main la partition d'un boss sur la grille du MIDI de sa
 * piste, l'écouter avec sa bande audio, puis l'essayer en combat.
 */
export default function SongEditor() {
  const handheld = isHandheld()
  const wide = useMediaQuery(`(min-width: ${MIN_WIDTH}px)`, true)
  const [forced, setForced] = useState(false)
  if (forced || (!handheld && wide)) return <Editor />
  return <DesktopOnly handheld={handheld} onContinue={() => setForced(true)} />
}

/** Largeur de fenêtre (px CSS) sous laquelle les contrôles se serrent trop. */
const MIN_WIDTH = 1024

const subscribeResize = (onChange: () => void) => {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

/**
 * Garde de l'éditeur : un téléphone, une tablette ou une fenêtre trop étroite.
 * Les indices pouvant tromper, on peut toujours passer outre.
 */
function DesktopOnly({ handheld, onContinue }: { handheld: boolean; onContinue: () => void }) {
  const width = useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth,
    () => MIN_WIDTH,
  )
  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">Éditeur de morceaux</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        {handheld
          ? 'L’éditeur se travaille sur ordinateur, au clavier.'
          : `La fenêtre mesure ${width} pixels de large, l’éditeur en demande ${MIN_WIDTH.toLocaleString('fr-FR')}. Agrandissez-la, ou réduisez le zoom du navigateur (Ctrl −, ⌘ − sur Mac).`}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" asChild>
          <a href="./">
            <ArrowLeft />
            Retour au jeu
          </a>
        </Button>
        <Button variant="ghost" onClick={onContinue}>
          Ouvrir quand même
        </Button>
      </div>
    </main>
  )
}

function Editor() {
  const { song, change, undo, redo, canUndo, canRedo } = useSongHistory()
  const [cursor, setCursor] = useState(0)
  const [subdivision, setSubdivision] = useState(DEFAULT_SUBDIVISION)
  const [pxPerBeat, setPxPerBeat] = useState<number>(ZOOM.default)
  const [bonus, setBonus] = useState(false)
  const [showPiano, setShowPiano] = useState(false)
  /** Essai en jeu : le morceau, et son départ (le curseur, à l'instant du clic). */
  const [testing, setTesting] = useState<{ song: BossSong; from: number } | null>(null)
  const [midiZone, setMidiZone] = useState<ZoneState>({ busy: false, error: null })
  const [importError, setImportError] = useState<string | null>(null)
  const [autoLevel, setAutoLevel] = useState<number | null>(null)
  const [selection, setSelection] = useState<ReadonlySet<number>>(NO_SELECTION)
  const clipboard = useRef<NoteClip | null>(null)
  const step = subdivision.ticks
  const world = songWorld(song)
  const distinctFret = world.tier >= BOSS_RULES.distinctFretFromTier

  const audio = useSongAudio()
  const playback = usePlayback(song, audio.buffer)
  const now = playback.tick ?? cursor
  const activeNote = playback.playing ? null : noteAtTick(song, cursor)
  const issues = useMemo(() => songIssues(song), [song])
  // Sélection : seules comptent les notes qui existent encore (après effacement, annulation…).
  const selected = useMemo(() => {
    const ids = song.notes.filter((note) => selection.has(note.id)).map((note) => note.id)
    return ids.length === selection.size ? selection : new Set(ids)
  }, [song.notes, selection])
  const select = useCallback((ids: ReadonlySet<number>, mode: SelectMode) => {
    setSelection((current) => {
      if (mode === 'replace') return ids.size === 0 && current.size === 0 ? current : ids
      const next = new Set(current)
      for (const id of ids) {
        if (mode === 'toggle' && next.has(id)) next.delete(id)
        else next.add(id)
      }
      return next
    })
  }, [])

  // Touches des notes (réglages du jeu), pour l'aide.
  const bindings = useKeyBindings()
  const noteKeys = NATURAL_PCS.map((pc) => bindings.notes[pc])
    .filter((binding) => binding !== undefined)
    .map((binding) => keyLabel(binding.key))
    .join(' ')

  // Gestes du clavier : ils lisent l'état courant sans réabonner l'écoute.
  const holding = useRef<Holding | null>(null)
  const latest = useRef({ song, cursor, step, bonus, playback, distinctFret, activeNote, selected })
  useEffect(() => {
    latest.current = { song, cursor, step, bonus, playback, distinctFret, activeNote, selected }
  })

  /** Écrit une note sur la ligne du curseur (ou de la tête de lecture), à la case la plus proche. */
  const write = useCallback(
    (pc: PitchClass, source: string, position?: Position) => {
      const {
        song: current,
        cursor: at,
        step: grid,
        bonus: asBonus,
        playback: play,
      } = latest.current
      const tick = play.playing ? Math.max(0, snapNearest(play.tick ?? at, grid)) : at
      const placed =
        position ??
        placeNote(pc, noteBefore(current, tick), { distinctFret: latest.current.distinctFret })
      const { song: next, note } = writeNote(current, {
        tick,
        ...placed,
        ...(asBonus ? { bonus: true as const } : {}),
      })
      change(() => next)
      playNote(midiAt(STANDARD_TUNING, placed.stringIndex, placed.fret), placed.stringIndex)
      holding.current = { source, id: note.id, start: tick, live: play.playing }
    },
    [change],
  )

  /** Fin d'une note tenue : pendant la lecture, son maintien court jusqu'au relâchement. */
  const release = useCallback(
    (source: string) => {
      const held = holding.current
      if (!held || held.source !== source) return
      holding.current = null
      const { playback: play, step: grid } = latest.current
      if (held.live && play.tick !== null) {
        const end = snapNearest(play.tick, grid)
        if (end - held.start >= grid) change((s) => holdUntil(s, held.id, end), { merge: true })
      }
    },
    [change],
  )

  /** Le curseur va à `tick` ; une note tenue en cours d'écriture s'allonge (ou raccourcit) jusque-là. */
  const seek = useCallback(
    (tick: number) => {
      const next = Math.max(0, Math.round(tick))
      setCursor(next)
      const held = holding.current
      if (held && !held.live) change((s) => holdUntil(s, held.id, next), { merge: true })
    },
    [change],
  )

  const stopPlayback = useCallback(() => {
    const { playback: play, step: grid } = latest.current
    if (!play.playing) return false
    const reached = play.stop()
    if (reached !== null) setCursor(Math.max(0, snapDown(reached, grid)))
    holding.current = null
    return true
  }, [])

  const togglePlay = useCallback(() => {
    if (stopPlayback()) return
    unlockAudio()
    latest.current.playback.play(latest.current.cursor)
  }, [stopPlayback])

  /** Une ligne plus bas (`rows` > 0, plus tard) ou plus haut. */
  const move = useCallback(
    (rows: number) => {
      stopPlayback()
      const { cursor: at, step: grid } = latest.current
      const base = rows > 0 ? snapDown(at, grid) : at % grid === 0 ? at : snapDown(at, grid) + grid
      seek(Math.max(0, base + rows * grid))
    },
    [seek, stopPlayback],
  )

  // Molette : balayage large, calé sur la grille ; avec Ctrl, l'échelle.
  const wheelAt = useRef<number | null>(null)
  const onWheel = useCallback(
    (event: WheelEvent) => {
      const pixels = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 600 : 1)
      if (event.ctrlKey || event.metaKey) {
        setPxPerBeat((zoom) =>
          Math.round(Math.min(ZOOM.max, Math.max(ZOOM.min, zoom * Math.exp(-pixels / 400)))),
        )
        return
      }
      stopPlayback()
      const { cursor: at, step: grid, song: current } = latest.current
      const from = wheelAt.current ?? at
      const target = Math.max(0, from + (pixels / WHEEL_PX_PER_BAR) * barTicks(current))
      wheelAt.current = target
      seek(snapNearest(target, grid))
    },
    [seek, stopPlayback],
  )
  // Un geste au clavier repart du curseur, pas du dernier point de la molette.
  useEffect(() => {
    wheelAt.current = null
  }, [step])

  useEffect(() => {
    if (testing) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTextField(event.target)) return
      const { song: current, cursor: at, activeNote: active, selected: picked } = latest.current
      const mod = event.ctrlKey || event.metaKey
      if (mod && !event.altKey && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
        return
      }
      if (mod && !event.altKey && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        redo()
        return
      }
      // Sélection : tout, copier, couper, coller (au curseur, qui passe après le bloc).
      if (mod && !event.altKey && !event.shiftKey) {
        const key = event.key.toLowerCase()
        if (key === 'a') {
          event.preventDefault()
          setSelection(new Set(current.notes.map((note) => note.id)))
          return
        }
        if ((key === 'c' || key === 'x') && picked.size > 0) {
          event.preventDefault()
          clipboard.current = copyNotes(current, picked)
          if (key === 'x') change((s) => removeNotes(s, picked))
          return
        }
        if (key === 'v' && clipboard.current && clipboard.current.length > 0) {
          event.preventDefault()
          stopPlayback()
          const clip = clipboard.current
          const pasted = pasteNotes(current, clip, at)
          change(() => pasted.song)
          setSelection(pasted.ids)
          seek(at + clipLength(clip, barTicks(current)))
          return
        }
      }
      // Alt ↑ ↓ : la sélection monte ou descend d'une ligne de la grille.
      if (event.altKey && !mod && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault()
        if (picked.size === 0) return
        const delta = (event.key === 'ArrowDown' ? 1 : -1) * latest.current.step
        change((s) => moveNotes(s, picked, delta))
        return
      }
      if (mod || event.altKey) return
      if (event.key !== 'Shift') wheelAt.current = null
      switch (event.key) {
        case ' ':
          event.preventDefault()
          if (!event.repeat) togglePlay()
          return
        case 'ArrowDown':
          event.preventDefault()
          return move(1)
        case 'ArrowUp':
          event.preventDefault()
          return move(-1)
        case 'PageDown':
          event.preventDefault()
          stopPlayback()
          return seek(snapDown(at, barTicks(current)) + barTicks(current))
        case 'PageUp':
          event.preventDefault()
          stopPlayback()
          return seek(Math.max(0, snapDown(at - 1, barTicks(current))))
        case 'Home':
          event.preventDefault()
          stopPlayback()
          return seek(0)
        case 'End': {
          event.preventDefault()
          stopPlayback()
          const last = current.notes.at(-1)
          return seek(last ? last.tick : 0)
        }
        case 'ArrowLeft':
        case 'ArrowRight': {
          event.preventDefault()
          if (!active) return
          const next = cyclePosition(active, event.key === 'ArrowRight' ? 1 : -1)
          change((s) => updateNote(s, active.id, next))
          playNote(midiAt(STANDARD_TUNING, next.stringIndex, next.fret), next.stringIndex)
          return
        }
        case 'Delete':
        case 'Backspace':
          event.preventDefault()
          if (picked.size > 0) {
            change((s) => removeNotes(s, picked))
            setSelection(NO_SELECTION)
          } else change((s) => removeNoteAt(s, at))
          return
        case 'Escape':
          if (!stopPlayback()) setSelection(NO_SELECTION)
          return
      }
      const resolution = resolveKey(event, event.shiftKey, readKeyBindings())
      if (!resolution || resolution.kind !== 'note') return
      event.preventDefault()
      if (event.repeat) return
      write(resolution.pc, `key:${event.code || event.key.toLowerCase()}`)
    }
    const onKeyUp = (event: KeyboardEvent) =>
      release(`key:${event.code || event.key.toLowerCase()}`)
    const onBlur = () => {
      holding.current = null
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [testing, change, undo, redo, move, seek, stopPlayback, togglePlay, write, release])

  // Clic sur une case du manche : la note de la ligne s'y pose (ou y est écrite).
  const pick = useCallback(
    (position: Position) => {
      const { song: current, cursor: at } = latest.current
      const existing = noteAtTick(current, at)
      if (existing) {
        change((s) => updateNote(s, existing.id, position))
        playNote(midiAt(STANDARD_TUNING, position.stringIndex, position.fret), position.stringIndex)
      } else {
        write(0, 'pointer', position)
        holding.current = null
      }
    },
    [change, write],
  )

  // Fichier MIDI : tempo et mesure du morceau, accords, gammes et boucle.
  const loadMidi = async (file: File) => {
    setMidiZone({ busy: true, error: null })
    try {
      const backing = readSongMidi(await file.arrayBuffer(), file.name)
      change((s) => withMidiTiming({ ...s, backing }))
      setMidiZone({ busy: false, error: null })
    } catch (error) {
      setMidiZone({
        busy: false,
        error: error instanceof MidiFileError ? error.message : 'Ce fichier MIDI est illisible.',
      })
    }
  }

  // Bande audio : décodée pour la lecture, gardée dans le navigateur.
  const loadTrack = async (file: File) => {
    const loaded = await audio.load(file)
    if (!loaded) return
    change((s) => ({ ...s, audio: { fileName: file.name, durationMs: loaded.durationMs } }))
    void saveAudio({ name: file.name, blob: file })
  }

  // Tout réinitialiser : morceau vierge, bande audio oubliée. Ctrl Z rend le
  // morceau (notes, MIDI) mais pas la bande, qu'il faudra déposer à nouveau.
  const resetAll = () => {
    stopPlayback()
    holding.current = null
    change(() => EMPTY_SONG)
    audio.clear()
    void clearAudio()
    setCursor(0)
    setSelection(NO_SELECTION)
    setAutoLevel(null)
    setBonus(false)
    setMidiZone({ busy: false, error: null })
    setImportError(null)
  }

  const exportSong = () => {
    const blob = new Blob([serializeSong(song)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${fileSlug(song.title)}.neckslayer.json`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const importInput = useRef<HTMLInputElement>(null)
  const importSong = async (file: File) => {
    const parsed = parseSong(await file.text())
    if (!parsed) {
      setImportError('Ce fichier n’est pas un morceau de l’éditeur.')
      return
    }
    setImportError(null)
    stopPlayback()
    change(() => parsed)
    setCursor(0)
  }

  const startTest = () => {
    stopPlayback()
    setTesting({ song, from: Math.max(0, Math.round(now)) })
  }
  // Essai : Échap ramène à l'éditeur.
  useEffect(() => {
    if (!testing) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTesting(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [testing])

  if (testing) {
    return (
      <BossScreen
        key="test"
        world={songWorld(testing.song)}
        song={testing.song}
        songFrom={testing.from}
        track={audio.buffer}
        onHome={() => setTesting(null)}
        modeSwitch={
          <Button size="sm" variant="ghost" onClick={() => setTesting(null)}>
            <ArrowLeft />
            Éditeur
          </Button>
        }
      />
    )
  }

  const testable = song.notes.some((note) => !note.bonus)

  return (
    <div data-slot="song-editor" className="flex h-dvh flex-col overflow-hidden">
      <header className="flex shrink-0 items-center gap-3 border-b px-4 py-2">
        <Button size="sm" variant="ghost" asChild>
          <a href="./" aria-label="Retour au jeu">
            <ArrowLeft />
            Jeu
          </a>
        </Button>
        <h1 className="hidden text-sm font-semibold whitespace-nowrap xl:block">
          Éditeur de morceaux
        </h1>
        <input
          aria-label="Titre du morceau"
          value={song.title}
          maxLength={120}
          onChange={(event) => {
            const title = event.target.value
            change((s) => ({ ...s, title }), { merge: true })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
          }}
          className="h-8 w-40 min-w-0 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 xl:w-56"
        />
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Skull className="size-4" aria-hidden />
          <select
            aria-label="Boss du morceau"
            value={world.id}
            onChange={(event) => {
              const worldId = event.target.value
              change((s) => ({ ...s, worldId }))
              event.currentTarget.blur()
            }}
            className="h-8 max-w-44 rounded-md border bg-background px-2 text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 xl:max-w-56"
          >
            {WORLDS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} · {tierLabel(w)}
              </option>
            ))}
          </select>
        </label>
        <div className="ml-auto flex items-center gap-1">
          {importError && <span className="mr-2 text-xs text-destructive">{importError}</span>}
          <ResetButton onReset={resetAll} />
          <Button
            size="icon"
            variant="ghost"
            aria-label="Annuler"
            disabled={!canUndo}
            onClick={undo}
          >
            <Undo2 />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Rétablir"
            disabled={!canRedo}
            onClick={redo}
          >
            <Redo2 />
          </Button>
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void importSong(file)
            }}
          />
          <Button
            size="sm"
            variant="ghost"
            aria-label="Importer un morceau"
            title="Importer un morceau (.neckslayer.json)"
            onClick={(event) => {
              event.currentTarget.blur()
              importInput.current?.click()
            }}
          >
            <Upload />
            <span className="hidden xl:inline">Importer</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Exporter le morceau"
            title="Exporter le morceau (.neckslayer.json)"
            onClick={(event) => {
              event.currentTarget.blur()
              exportSong()
            }}
          >
            <Download />
            <span className="hidden xl:inline">Exporter</span>
          </Button>
          <BossSpeedControl className="ml-2" />
          <Button
            size="sm"
            className="ml-2"
            disabled={!testable}
            title={
              testable
                ? 'Lance le combat depuis la ligne de frappe (le curseur).'
                : 'Écris au moins une note du boss (non bonus).'
            }
            onClick={startTest}
          >
            <Skull />
            Tester en jeu
          </Button>
        </div>
      </header>

      <EditorStage
        song={song}
        now={now}
        playing={playback.playing}
        step={step}
        pxPerBeat={pxPerBeat}
        activeId={activeNote?.id ?? null}
        selectedIds={selected}
        onSelect={select}
        onSeek={(tick) => {
          stopPlayback()
          seek(tick)
        }}
        onPick={pick}
        onWheel={onWheel}
        onPan={(tick, done) => {
          stopPlayback()
          wheelAt.current = null
          seek(done ? snapNearest(Math.max(0, tick), step) : tick)
        }}
        piano={
          showPiano ? (
            <EditorPiano onPress={(pc) => write(pc, 'piano')} onRelease={() => release('piano')} />
          ) : null
        }
      />

      <EditorControls
        song={song}
        cursor={Math.max(0, Math.round(now))}
        midi={{
          ...midiZone,
          onFile: (file) => void loadMidi(file),
          onClear: () => {
            setMidiZone({ busy: false, error: null })
            change((s) => withMidiTiming({ ...s, backing: null }))
          },
        }}
        audio={{
          busy: audio.busy,
          error: audio.error,
          loadedMs: audio.buffer ? audio.buffer.duration * 1000 : null,
          onFile: (file) => void loadTrack(file),
          onClear: () => {
            stopPlayback()
            audio.clear()
            void clearAudio()
            change((s) => ({ ...s, audio: null }))
          },
        }}
        onAuto={(level) => {
          stopPlayback()
          change((s) => autoFill(s, level, { distinctFret }).song)
          setAutoLevel(level.level)
        }}
        autoLevel={autoLevel}
        subdivision={subdivision}
        onSubdivision={setSubdivision}
        pxPerBeat={pxPerBeat}
        onZoom={setPxPerBeat}
        playing={playback.playing}
        onPlay={togglePlay}
        onRewind={() => {
          stopPlayback()
          seek(0)
        }}
        bonus={bonus}
        onBonus={setBonus}
        activeNote={activeNote}
        selection={{
          count: selected.size,
          bonus: song.notes.filter((note) => selected.has(note.id) && note.bonus).length,
          onBonus: (asBonus) => change((s) => setNotesBonus(s, selected, asBonus)),
          onDelete: () => {
            change((s) => removeNotes(s, selected))
            setSelection(NO_SELECTION)
          },
          onClear: () => setSelection(NO_SELECTION),
        }}
        onLoot={(loot) => {
          if (activeNote) change((s) => setNoteLoot(s, activeNote.id, loot))
        }}
        showPiano={showPiano}
        onPiano={setShowPiano}
        issues={issues}
        onJump={(tick) => {
          stopPlayback()
          seek(tick)
        }}
        noteKeys={noteKeys}
      />
    </div>
  )
}

/** Petit clavier de l'éditeur : un appui écrit la note, le maintenir avec ↓ la tient. */
function EditorPiano({
  onPress,
  onRelease,
}: {
  onPress: (pc: PitchClass) => void
  onRelease: () => void
}) {
  return <Piano onPress={onPress} onRelease={onRelease} showKeyHints />
}

/** « Tout réinitialiser », à confirmer d'un second appui dans les trois secondes. */
function ResetButton({ onReset }: { onReset: () => void }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), RESET_CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [armed])
  return (
    <Button
      size="sm"
      variant={armed ? 'destructive' : 'ghost'}
      aria-label={armed ? 'Confirmer la remise à zéro' : 'Tout réinitialiser'}
      title="Efface notes, titre, MIDI et bande audio. Ctrl Z rend le morceau, mais la bande audio sera à déposer à nouveau."
      onClick={(event) => {
        event.currentTarget.blur()
        if (!armed) return setArmed(true)
        setArmed(false)
        onReset()
      }}
    >
      <RotateCcw />
      {armed ? 'Confirmer ?' : <span className="hidden 2xl:inline">Tout réinitialiser</span>}
    </Button>
  )
}
