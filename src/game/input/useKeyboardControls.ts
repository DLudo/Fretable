import { useEffect, useRef, useState } from 'react'

import type { PitchClass } from '@/game/music/notes'
import { resolveKey, type KeyResolution } from './keymap'
import { midiNoteToPc, onMidiNote, requestMidi } from './midi'
import { readKeyBindings, readMidiSettings, useMidiSettings } from './store'

export interface KeyboardControlsOptions {
  /** Note jouée au clavier (ordinateur ou MIDI). */
  onNote?: (pc: PitchClass) => void
  /** Touche relâchée (notes tenues du boss) ; aussi quand la fenêtre perd le focus. */
  onRelease?: (pc: PitchClass) => void
  /** Maj + Mi / Maj + Si : aucune touche noire. */
  onNoSharp?: (natural: PitchClass) => void
  /** Entrée ou Espace (démarrer, rejouer…). */
  onConfirm?: () => void
}

export interface KeyboardControlsState {
  /** Maj maintenue : mode dièse. */
  sharpMode: boolean
  /** Notes actuellement enfoncées au clavier (retour visuel sur le piano). */
  pressed: ReadonlySet<PitchClass>
}

function isInteractive(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(BUTTON|A|INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  )
}

/**
 * Contrôles clavier : touches réglables (par défaut q s d j k l m → Do Ré Mi
 * Fa Sol La Si, Maj pour le dièse), et clavier MIDI s'il est activé dans les
 * réglages, toute octave confondue.
 */
export function useKeyboardControls(options: KeyboardControlsOptions): KeyboardControlsState {
  const handlers = useRef(options)
  useEffect(() => {
    handlers.current = options
  })

  const [sharpMode, setSharpMode] = useState(false)
  const [pressed, setPressed] = useState<ReadonlySet<PitchClass>>(() => new Set())
  // Touche physique → note déclenchée, pour relâcher la bonne note même si Maj a changé entre-temps.
  const held = useRef(new Map<string, PitchClass>())

  useEffect(() => {
    const syncPressed = () => setPressed(new Set(held.current.values()))

    const onKeyDown = (event: KeyboardEvent) => {
      setSharpMode(event.shiftKey)
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'Enter' || event.key === ' ') {
        // Un bouton focalisé gère déjà Entrée/Espace nativement : pas de double déclenchement.
        if (isInteractive(event.target)) return
        event.preventDefault()
        if (!event.repeat) handlers.current.onConfirm?.()
        return
      }
      const resolution: KeyResolution | null = resolveKey(event, event.shiftKey, readKeyBindings())
      if (!resolution) return
      event.preventDefault()
      if (event.repeat) return
      if (resolution.kind === 'no-sharp') {
        handlers.current.onNoSharp?.(resolution.natural)
        return
      }
      held.current.set(event.code || event.key.toLowerCase(), resolution.pc)
      syncPressed()
      handlers.current.onNote?.(resolution.pc)
    }

    const releaseHeld = (id: string) => {
      const pc = held.current.get(id)
      if (pc === undefined) return
      held.current.delete(id)
      syncPressed()
      // Une autre touche physique peut encore tenir la même note.
      if (![...held.current.values()].includes(pc)) handlers.current.onRelease?.(pc)
    }

    const onKeyUp = (event: KeyboardEvent) => {
      setSharpMode(event.shiftKey)
      releaseHeld(event.code || event.key.toLowerCase())
    }

    // Clavier MIDI : chaque touche tenue est suivie à part (« midi:<périphérique>:<note> »).
    const offMidi = onMidiNote((event) => {
      const { enabled, deviceId } = readMidiSettings()
      if (!enabled || (deviceId !== 'all' && deviceId !== event.deviceId)) return
      const id = `midi:${event.deviceId}:${event.note}`
      if (event.type === 'off') return releaseHeld(id)
      if (held.current.has(id)) return
      const pc = midiNoteToPc(event.note)
      held.current.set(id, pc)
      syncPressed()
      handlers.current.onNote?.(pc)
    })

    const reset = () => {
      setSharpMode(false)
      const released = new Set(held.current.values())
      held.current.clear()
      syncPressed()
      released.forEach((pc) => handlers.current.onRelease?.(pc))
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', reset)
    return () => {
      offMidi()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', reset)
    }
  }, [])

  // Clavier MIDI activé : l'accès est (re)demandé à l'ouverture d'une partie.
  const midiEnabled = useMidiSettings().enabled
  useEffect(() => {
    if (midiEnabled) void requestMidi()
  }, [midiEnabled])

  return { sharpMode, pressed }
}
