import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { CornerDownLeft } from 'lucide-react'

import { playMuted, playNote } from '@/audio'
import { Button } from '@/components/ui/button'
import { INITIATION_RULES, NOTATION } from '@/game/config'
import { DEFAULT_FINGERS, FINGER_NAMES, NATURAL_PCS } from '@/game/initiation'
import { isDefaultBindings, keyLabel, resolveKey } from '@/game/input/keymap'
import { readKeyBindings, useKeyBindings } from '@/game/input/store'
import { noteName, type PitchClass } from '@/game/music/notes'
import { useElementSize } from '@/hooks/useElementSize'
import { cn } from '@/lib/utils'
import { ease } from '@/theme/motion'
import { KeyImpact } from './KeyImpact'
import {
  handShapes,
  KEY_SIZE,
  KEYBOARD_KEYS,
  KEYBOARD_SIZE,
  type FingerShape,
} from './keyboard-layout'

/**
 * Premier écran du prologue. Une description en deux phrases, puis le clavier,
 * les touches des notes en surbrillance et, dessous, les doigts qui les
 * tiennent. « Suivant » efface le reste du clavier : les sept touches se
 * rangent en ligne, chacune coiffant sa note, et le joueur les frappe dans
 * l'ordre, de Do à Si, la touche attendue en focus. La dernière frappée,
 * « Suivant » (ou Entrée) ouvre le manche.
 */

/** Une touche de note : sa note, la touche qui la joue, et sa place sur le clavier dessiné (s'il l'a). */
interface NoteKey {
  pc: PitchClass
  key: string
  label: string
  cap: (typeof KEYBOARD_KEYS)[number] | null
}

/** Hauteur de la scène, en unités de touche : clavier, mains et légendes. */
const STAGE_HEIGHT = 7.5
/** Haut des doigts, en unités, et longueur du plus long (le majeur). */
const HANDS_TOP = KEYBOARD_SIZE.height + 0.45
const FINGER_MAX = 1.3
const FINGER_WIDTH = 0.56
const PALM_TOP = HANDS_TOP + FINGER_MAX - 0.15
const PALM_HEIGHT = 1
/** Ligne des touches de l'exercice : taille et espacement, en unités. */
const LINE_KEY = 1.4
const LINE_GAP = 0.4

/** Taille de l'unité (px) : la scène tient dans l'espace donné, sans dépasser 64 px. */
const unitFor = (width: number, height: number) =>
  Math.max(18, Math.min(64, width / (KEYBOARD_SIZE.width + 0.4), height / STAGE_HEIGHT))

export interface KeyboardStageProps {
  /** Délai d'apparition (s) : le temps du fondu au noir qui ouvre le prologue. */
  appearDelay: number
  /** Les sept touches frappées, « Suivant » : place au manche. */
  onComplete: () => void
}

export function KeyboardStage({ appearDelay, onComplete }: KeyboardStageProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  const bindings = useKeyBindings()
  const keys = useMemo<NoteKey[]>(
    () =>
      NATURAL_PCS.flatMap((pc) => {
        const binding = bindings.notes[pc]
        if (!binding) return []
        return [
          {
            pc,
            key: binding.key,
            label: keyLabel(binding.key),
            cap: KEYBOARD_KEYS.find((cap) => cap.key === binding.key) ?? null,
          },
        ]
      }),
    [bindings],
  )
  // Les doigts ne se dessinent que sur les touches d'origine : ailleurs, ils tromperaient.
  const showHands = isDefaultBindings(bindings)

  const [mode, setMode] = useState<'intro' | 'drill'>('intro')
  // Touches frappées (dans l'ordre) ; la suivante est en focus.
  const [done, setDone] = useState(0)
  // L'exercice s'ouvre une fois les notes apparues sous les touches.
  const [ready, setReady] = useState(false)
  const [impacts, setImpacts] = useState<{ id: number; index: number }[]>([])
  const [miss, setMiss] = useState(0)
  const nextId = useRef(0)
  const finished = mode === 'drill' && done >= keys.length

  const [areaRef, area] = useElementSize<HTMLDivElement>()
  const u = unitFor(area.width, area.height)
  const stageWidth = KEYBOARD_SIZE.width * u

  // Notes sous les touches : l'une après l'autre, le tout en `noteNamesRevealMs`.
  const revealS = INITIATION_RULES.noteNamesRevealMs / 1000
  const noteDuration = reduceMotion ? 0.2 : 0.45
  const noteStagger = keys.length > 1 ? (revealS - noteDuration) / (keys.length - 1) : 0
  const moveS = reduceMotion ? 0 : 0.6

  const startDrill = () => {
    setMode('drill')
    window.setTimeout(() => setReady(true), (moveS + revealS) * 1000)
  }

  const press = useCallback(
    (pc: PitchClass) => {
      if (mode !== 'drill' || !ready || done >= keys.length) return
      const expected = keys[done]
      if (pc === expected.pc) {
        playNote(48 + pc, 1)
        setImpacts((list) => [...list, { id: ++nextId.current, index: done }])
        setDone(done + 1)
        setMiss(0)
      } else {
        playMuted(48 + expected.pc, 1)
        setMiss((count) => count + 1)
      }
    },
    [mode, ready, done, keys],
  )

  // Clavier : la note de chaque touche, dièses compris (Maj), pour juger la frappe.
  useEffect(() => {
    if (mode !== 'drill') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      const resolution = resolveKey(event, event.shiftKey, readKeyBindings())
      if (!resolution || resolution.kind !== 'note') return
      event.preventDefault()
      press(resolution.pc)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mode, press])

  // Entrée valide « Suivant », même quand le bouton n'a pas le focus.
  const nextVisible = mode === 'intro' || finished
  const advance = mode === 'intro' ? startDrill : onComplete
  const advanceRef = useRef(advance)
  useEffect(() => {
    advanceRef.current = advance
  })
  useEffect(() => {
    if (!nextVisible) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat) return
      if (event.target instanceof HTMLButtonElement) return
      event.preventDefault()
      advanceRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [nextVisible])

  // Place de chaque touche de note : sur le clavier, puis dans la ligne de l'exercice.
  const lineWidth = keys.length * LINE_KEY + (keys.length - 1) * LINE_GAP
  const lineLeft = (KEYBOARD_SIZE.width - lineWidth) / 2
  const lineTop = (STAGE_HEIGHT - LINE_KEY - 1.1) / 2
  const placeOf = (noteKey: NoteKey, index: number) =>
    mode === 'drill'
      ? { x: lineLeft + index * (LINE_KEY + LINE_GAP), y: lineTop, size: LINE_KEY }
      : noteKey.cap
        ? { x: noteKey.cap.x, y: noteKey.cap.y, size: KEY_SIZE }
        : null

  const introDelay = appearDelay
  const keyboardDelay = appearDelay + (reduceMotion ? 0 : 0.7)
  const handsDelay = keyboardDelay + (reduceMotion ? 0 : 0.45)
  const buttonDelay = handsDelay + (reduceMotion ? 0 : 0.5)

  return (
    <div className="flex h-full w-full flex-col items-center gap-4 px-6 pt-[clamp(1.5rem,7vh,4rem)] pb-6 short:gap-2 short:pt-4 short:pb-3">
      <header className="flex min-h-[6.5rem] shrink-0 flex-col items-center justify-center text-center short:min-h-[3.75rem]">
        <AnimatePresence mode="wait" initial={true}>
          {mode === 'intro' ? (
            <motion.div
              key="intro"
              className="flex max-w-xl flex-col items-center gap-2.5 short:gap-1"
              initial={{ opacity: 0, y: 8 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { delay: introDelay, duration: 0.7, ease: ease.outQuart },
              }}
              exit={{ opacity: 0, transition: { duration: 0.25 } }}
            >
              <p className="text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">
                Initiation
              </p>
              <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl short:text-xl">
                Un point s’allume sur le manche&nbsp;: trouve sa note.
              </h1>
              <p className="text-sm text-balance text-muted-foreground short:text-xs">
                Chaque note a sa touche. Pose tes doigts sur la rangée du milieu&nbsp;: sept
                touches, sept notes, de Do à Si.
              </p>
            </motion.div>
          ) : (
            <motion.h1
              key="drill"
              className="text-3xl font-bold tracking-tight text-balance sm:text-4xl short:text-xl"
              initial={{ opacity: 0, y: 8 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { delay: 0.15, duration: 0.45, ease: ease.outQuart },
              }}
              exit={{ opacity: 0, transition: { duration: 0.2 } }}
            >
              Appuyez sur les notes correspondantes
            </motion.h1>
          )}
        </AnimatePresence>
      </header>

      <div ref={areaRef} className="flex min-h-0 w-full flex-1 items-center justify-center">
        {area.width > 0 && (
          <div
            data-slot="prologue-keyboard"
            className="relative shrink-0"
            style={{ width: stageWidth, height: STAGE_HEIGHT * u }}
          >
            {/* Le reste du clavier et les mains : ils s'effacent au passage à l'exercice. */}
            <AnimatePresence>
              {mode === 'intro' && (
                <motion.div
                  key="keyboard"
                  className="absolute inset-0"
                  exit={{ opacity: 0, transition: { duration: reduceMotion ? 0.1 : 0.35 } }}
                >
                  <motion.div
                    className="absolute inset-0"
                    initial={{ opacity: 0, y: reduceMotion ? 0 : 10 }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      transition: { delay: keyboardDelay, duration: 0.7, ease: ease.outQuart },
                    }}
                  >
                    {KEYBOARD_KEYS.filter((cap) => !keys.some((k) => k.cap === cap)).map((cap) => (
                      <span
                        key={cap.key}
                        aria-hidden
                        className="absolute flex items-center justify-center rounded-[0.18em] border border-border/70 bg-card/40 font-medium text-muted-foreground/45"
                        style={{
                          left: cap.x * u,
                          top: cap.y * u,
                          width: cap.width * u,
                          height: KEY_SIZE * u,
                          fontSize: 0.32 * u,
                        }}
                      >
                        {cap.label}
                        {cap.bump && (
                          <span
                            className="absolute bottom-[14%] h-[2px] w-[22%] rounded-full bg-muted-foreground/40"
                            aria-hidden
                          />
                        )}
                      </span>
                    ))}
                  </motion.div>
                  {showHands && <Hands u={u} delay={handsDelay} reduceMotion={reduceMotion} />}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Les touches des notes : en surbrillance sur le clavier, puis en ligne. */}
            {keys.map((noteKey, index) => {
              const place = placeOf(noteKey, index)
              if (!place) return null
              const focused = mode === 'drill' && ready && index === done
              const struck = mode === 'drill' && index < done
              return (
                <motion.button
                  key={noteKey.key}
                  type="button"
                  tabIndex={-1}
                  data-slot="prologue-key"
                  data-key={noteKey.key}
                  data-state={focused ? 'focus' : struck ? 'done' : 'idle'}
                  aria-label={`${noteKey.label} : ${noteName(noteKey.pc, NOTATION)}`}
                  disabled={mode !== 'drill' || struck}
                  onPointerDown={(event) => {
                    event.preventDefault()
                    press(noteKey.pc)
                  }}
                  className={cn(
                    'absolute flex items-center justify-center rounded-[0.18em] border font-semibold transition-[background-color,border-color,color,box-shadow] duration-300 outline-none disabled:cursor-default',
                    struck
                      ? 'border-border bg-card/30 text-muted-foreground/40'
                      : 'border-foreground/80 bg-foreground/10 text-foreground shadow-[0_0_14px_color-mix(in_oklab,var(--foreground)_22%,transparent)]',
                  )}
                  initial={{ opacity: 0, y: reduceMotion ? 0 : 10 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    left: place.x * u,
                    top: place.y * u,
                    width: place.size * u,
                    height: place.size * u,
                    fontSize: place.size * u * 0.36,
                  }}
                  transition={{
                    opacity: { delay: mode === 'intro' ? keyboardDelay : 0, duration: 0.7 },
                    y: { delay: mode === 'intro' ? keyboardDelay : 0, duration: 0.7 },
                    default: { duration: moveS, ease: ease.inOut },
                  }}
                  style={{ left: place.x * u, top: place.y * u }}
                >
                  <motion.span
                    key={focused ? `miss-${miss}` : 'still'}
                    className="relative"
                    initial={{ x: 0 }}
                    animate={
                      focused && miss > 0 && !reduceMotion ? { x: [0, -6, 5, -3, 2, 0] } : { x: 0 }
                    }
                    transition={{ duration: 0.3 }}
                  >
                    {noteKey.label}
                  </motion.span>
                  {/* Focus : le trait épaissi respire de 50 % à 100 %, halo autour. */}
                  {focused && (
                    <motion.span
                      aria-hidden
                      data-slot="prologue-key-focus"
                      className="pointer-events-none absolute -inset-[3px] rounded-[0.22em] border-[3px] border-marker shadow-[0_0_18px_4px_color-mix(in_oklab,var(--marker)_45%,transparent),inset_0_0_10px_color-mix(in_oklab,var(--marker)_25%,transparent)]"
                      initial={{ opacity: 0.5 }}
                      animate={reduceMotion ? { opacity: 1 } : { opacity: [0.5, 1, 0.5] }}
                      transition={
                        reduceMotion
                          ? { duration: 0.2 }
                          : { duration: 1.2, repeat: Infinity, ease: ease.inOut }
                      }
                    />
                  )}
                </motion.button>
              )
            })}

            {/* Sous chaque touche, sa note : l'une après l'autre, en glissant vers le haut. */}
            {mode === 'drill' &&
              keys.map((noteKey, index) => {
                const x = lineLeft + index * (LINE_KEY + LINE_GAP)
                return (
                  <motion.span
                    key={`note-${noteKey.key}`}
                    data-slot="prologue-note"
                    className={cn(
                      'absolute text-center font-bold tracking-tight transition-colors duration-300',
                      index < done ? 'text-muted-foreground/40' : 'text-foreground',
                    )}
                    style={{
                      left: x * u,
                      top: (lineTop + LINE_KEY + 0.3) * u,
                      width: LINE_KEY * u,
                      fontSize: 0.5 * u,
                    }}
                    initial={{ opacity: 0, y: reduceMotion ? 0 : 0.45 * u }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      delay: moveS + index * noteStagger,
                      duration: noteDuration,
                      ease: ease.outQuart,
                    }}
                  >
                    {noteName(noteKey.pc, NOTATION)}
                  </motion.span>
                )
              })}

            {/* Impacts de frappe, par-dessus les touches (qui, elles, s'éteignent). */}
            {impacts.map(({ id, index }) => (
              <div
                key={id}
                className="pointer-events-none absolute"
                style={{
                  left: (lineLeft + index * (LINE_KEY + LINE_GAP)) * u,
                  top: lineTop * u,
                  width: LINE_KEY * u,
                  height: LINE_KEY * u,
                }}
              >
                <KeyImpact
                  id={id}
                  pc={keys[index].pc}
                  size={LINE_KEY * u}
                  onDone={() => setImpacts((list) => list.filter((impact) => impact.id !== id))}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <footer className="flex h-12 shrink-0 items-center justify-center short:h-10">
        <AnimatePresence>
          {nextVisible && (
            <motion.div
              key={mode}
              initial={{ opacity: 0, y: 6 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: {
                  delay: mode === 'intro' ? buttonDelay : 0.35,
                  duration: 0.4,
                  ease: ease.outQuart,
                },
              }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
            >
              <Button size="lg" data-slot="prologue-next" autoFocus onClick={advance}>
                Suivant
                <CornerDownLeft aria-hidden className="opacity-60" />
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </footer>
    </div>
  )
}

/** Les deux mains, sous le clavier : les doigts des touches de note ressortent. */
function Hands({ u, delay, reduceMotion }: { u: number; delay: number; reduceMotion: boolean }) {
  const fingers = handShapes()
  const palms = (['left', 'right'] as const).map((hand) => {
    const xs = fingers.filter((f) => f.hand === hand && f.finger !== 'thumb').map((f) => f.x)
    return { hand, from: Math.min(...xs) - 0.42, to: Math.max(...xs) + 0.42 }
  })
  return (
    <motion.div
      aria-hidden
      data-slot="prologue-hands"
      className="absolute inset-0"
      initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.7, ease: ease.outQuart }}
    >
      {palms.map(({ hand, from, to }) => (
        <span
          key={hand}
          className="absolute rounded-t-[0.35em] rounded-b-[1.1em] border border-foreground/12 bg-foreground/[0.04]"
          style={{
            left: from * u,
            top: PALM_TOP * u,
            width: (to - from) * u,
            height: PALM_HEIGHT * u,
            fontSize: u,
          }}
        />
      ))}
      {fingers.map((finger) => (
        <FingerCap
          key={`${finger.hand}-${finger.finger}`}
          finger={finger}
          u={u}
          // Petit écran : les noms, trop serrés, se répartissent sur deux lignes.
          stagger={u < 48 && finger.key !== null && rankInHand(fingers, finger) % 2 === 1}
        />
      ))}
      {palms.map(({ hand, from, to }) => (
        <span
          key={`${hand}-caption`}
          className="absolute text-center font-medium tracking-[0.14em] text-muted-foreground/70 uppercase"
          style={{
            left: from * u,
            top: (PALM_TOP + PALM_HEIGHT + 0.12) * u,
            width: (to - from) * u,
            fontSize: Math.max(9, 0.19 * u),
          }}
        >
          {hand === 'left' ? 'Main gauche' : 'Main droite'}
        </span>
      ))}
    </motion.div>
  )
}

/** Rang d'un doigt parmi ceux de sa main qui tiennent une touche, de gauche à droite. */
const rankInHand = (fingers: readonly FingerShape[], finger: FingerShape) =>
  fingers
    .filter((f) => f.hand === finger.hand && f.key !== null)
    .sort((a, b) => a.x - b.x)
    .indexOf(finger)

/** Un doigt : une gélule dressée vers sa touche, son nom dans la paume. */
function FingerCap({ finger, u, stagger }: { finger: FingerShape; u: number; stagger: boolean }) {
  const playing = finger.key !== null && finger.key in DEFAULT_FINGERS
  if (finger.finger === 'thumb') {
    // Le pouce part du bas de la paume, côté intérieur, et se dresse vers la barre d'espace.
    const height = FINGER_MAX * finger.length * 1.45
    const baseY = PALM_TOP + PALM_HEIGHT * 0.92
    return (
      <span
        className="absolute rounded-full border border-foreground/12 bg-foreground/[0.05]"
        style={{
          left: (finger.x - FINGER_WIDTH / 2) * u,
          top: (baseY - height) * u,
          width: FINGER_WIDTH * u,
          height: height * u,
          transform: `rotate(${finger.hand === 'left' ? 38 : -38}deg)`,
          transformOrigin: '50% 100%',
        }}
      />
    )
  }
  const height = FINGER_MAX * finger.length
  const top = HANDS_TOP + (FINGER_MAX - height)
  return (
    <>
      <span
        data-finger={finger.finger}
        className={cn(
          'absolute rounded-full border',
          playing
            ? 'border-foreground/60 bg-foreground/[0.14]'
            : 'border-foreground/12 bg-foreground/[0.05]',
        )}
        style={{
          left: (finger.x - FINGER_WIDTH / 2) * u,
          top: top * u,
          width: FINGER_WIDTH * u,
          height: (PALM_TOP - top + 0.35) * u,
        }}
      >
        {/* Le bout du doigt, qui se pose sur la touche. */}
        {playing && (
          <span
            className="absolute top-[0.12em] left-1/2 -translate-x-1/2 rounded-full bg-marker shadow-[0_0_10px_var(--marker)]"
            style={{ width: 0.16 * u, height: 0.16 * u, fontSize: u }}
          />
        )}
      </span>
      {playing && (
        <span
          className="absolute -translate-x-1/2 leading-tight font-medium whitespace-nowrap text-foreground/80"
          style={{
            left: finger.x * u,
            top: (PALM_TOP + (stagger ? 0.62 : 0.4)) * u,
            fontSize: Math.max(8, 0.18 * u),
          }}
        >
          {FINGER_NAMES[finger.finger]}
        </span>
      )}
    </>
  )
}
