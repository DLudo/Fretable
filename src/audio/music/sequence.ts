import type { ChallengeSong } from '@/game/challenges/catalog'
import { STEPS_PER_BAR, steps, type Groove } from './grooves'

/** Voix de la musique : batterie, puis guitare rythmique (basse doublée). */
export type Instrument =
  'kick' | 'snare' | 'hat' | 'hatOpen' | 'crash' | 'chug' | 'accent' | 'tremolo'

/** Ce qui sonne sur un pas : l'instrument, et pour la guitare, son accord (demi-tons au-dessus de la tonique). */
export interface MusicEvent {
  instrument: Instrument
  chord?: number
}

/**
 * Avant la première note à jouer, l'intro : la guitare pose l'accord de la
 * tonique à chaque mesure sur un charleston discret, puis la dernière mesure
 * lance le morceau (accords étouffés, roulement de caisse claire). La musique
 * entière part avec la première note, sur une cymbale.
 */
const INTRO = {
  guitar: steps('X... .... .... ....'),
  hat: steps('x... x... x... x...'),
}
const FILL = {
  kick: steps('x... .... x... x...'),
  snare: steps('.... .... .... xxxx'),
  hat: steps('x... x... .... ....'),
  guitar: steps('X... .... x.x. x.x.'),
}

const GUITAR: Readonly<Record<string, Instrument>> = { x: 'chug', X: 'accent', t: 'tremolo' }

/** Groove compilé : ses motifs ramenés à seize pas. */
interface Compiled {
  kick: string
  snare: string
  hat: string
  guitar: string
}
const compiled = new WeakMap<Groove, Compiled>()
const compile = (groove: Groove): Compiled => {
  let done = compiled.get(groove)
  if (!done) {
    done = {
      kick: steps(groove.kick),
      snare: steps(groove.snare),
      hat: steps(groove.hat),
      guitar: steps(groove.guitar),
    }
    compiled.set(groove, done)
  }
  return done
}

/**
 * Ce qui sonne au pas `step` (une double croche) du morceau. Le pas 0 est le
 * premier temps de la première mesure, celui où tombe la première note à
 * jouer ; les pas négatifs sont ceux de l'intro. Les accords suivent
 * `progression`, une mesure chacun, en boucle ; une cymbale marque chaque
 * retour à son début.
 */
export function stepEvents(
  song: Pick<ChallengeSong, 'progression'>,
  groove: Groove,
  step: number,
): MusicEvent[] {
  const bar = Math.floor(step / STEPS_PER_BAR)
  const pos = step - bar * STEPS_PER_BAR
  const loop = Math.max(1, song.progression.length)
  const chord = bar < 0 ? (song.progression[0] ?? 0) : (song.progression[bar % loop] ?? 0)
  const pattern =
    bar >= 0
      ? compile(groove)
      : bar === -1
        ? FILL
        : { kick: '', snare: '', hat: INTRO.hat, guitar: INTRO.guitar }
  const events: MusicEvent[] = []
  if (bar >= 0 && pos === 0 && bar % loop === 0) events.push({ instrument: 'crash' })
  if (pattern.kick[pos] === 'x') events.push({ instrument: 'kick' })
  if (pattern.snare[pos] === 'x') events.push({ instrument: 'snare' })
  const hat = pattern.hat[pos]
  if (hat === 'x') events.push({ instrument: 'hat' })
  else if (hat === 'o') events.push({ instrument: 'hatOpen' })
  const guitar = GUITAR[pattern.guitar[pos] ?? '.']
  if (guitar) events.push({ instrument: guitar, chord })
  return events
}

/** Durée d'un pas (une double croche) au tempo `bpm` (ms). */
export const stepMsOf = (bpm: number): number => 60_000 / bpm / 4

/** Premier pas qui tombe à `at` ou après, pour un morceau dont le pas 0 tombe à `anchor` (ms). */
export const firstStepFrom = (at: number, anchor: number, stepMs: number): number =>
  Math.ceil((at - anchor) / stepMs - 1e-9) + 0 // + 0 : jamais de « -0 ».

/** Note d'une partition du boss, telle que la musique la voit. */
interface CadenceNote {
  hitAt: number
  bonus?: true
  onBeat?: true
}

/**
 * Instant (ms, horloge de `performance.now()`) où tombe la première note de la
 * cadence : le pas 0 de la musique. Les notes de la cadence (notes du boss, et
 * notes bonus sur le temps) tombent toutes les `intervalMs` ; on le déduit de
 * la première qui n'est pas encore jugée (index `cursor` ou après), dont une
 * reprise a pu décaler l'arrivée. Les notes bonus intercalées n'en font pas
 * partie. `null` s'il n'en reste aucune.
 */
export function musicAnchor(
  notes: readonly CadenceNote[],
  cursor: number,
  intervalMs: number,
): number | null {
  let slot = 0
  for (let index = 0; index < notes.length; index++) {
    const note = notes[index]
    if (note.bonus && !note.onBeat) continue
    if (index >= cursor) return note.hitAt - slot * intervalMs
    slot++
  }
  return null
}

/** Accord rendu à la guitare : la tonique décalée de `chord` demi-tons, ramenée dans le grave (MIDI ≤ 47). */
export function chordRoot(rootMidi: number, chord: number): number {
  let midi = rootMidi + chord
  while (midi > 47) midi -= 12
  while (midi < 28) midi += 12
  return midi
}
