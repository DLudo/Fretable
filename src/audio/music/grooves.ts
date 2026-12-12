import type { MusicStyle } from '@/game/challenges/catalog'

/**
 * Groove d'un style : une mesure de 4/4 en seize doubles croches, instrument
 * par instrument. Chaque motif s'écrit d'un caractère par pas (les espaces ne
 * servent qu'à la lecture, un groupe par temps) :
 *
 * - grosse caisse et caisse claire : `x` frappe, `.` silence ;
 * - charleston : `x` fermé, `o` ouvert ;
 * - guitare : `x` accord étouffé de la paume, `X` accord accentué qui sonne
 *   (jusqu'à la frappe suivante, au plus `ringS`), `t` trémolo (note brève et
 *   claire, sans étouffoir), `.` silence.
 */
export interface Groove {
  kick: string
  snare: string
  hat: string
  guitar: string
  /** Durée de résonance d'un accord accentué (s). */
  ringS: number
}

export const STEPS_PER_BAR = 16

export const GROOVES: Readonly<Record<MusicStyle, Groove>> = {
  // Lent et écrasant : un accord qui sonne à chaque demi-mesure, caisse claire au troisième temps.
  doom: {
    kick: 'x... .... x.x. ....',
    snare: '.... .... x... ....',
    hat: 'x... x... x... x...',
    guitar: 'X... .... X... ....',
    ringS: 1.6,
  },
  // Croche et deux doubles : le galop, guitare et grosse caisse à l'unisson.
  gallop: {
    kick: 'x.xx x.xx x.xx x.xx',
    snare: '.... x... .... x...',
    hat: 'x.x. x.x. x.x. x.x.',
    guitar: 'X.xx x.xx X.xx x.xx',
    ringS: 0.5,
  },
  // Syncopes chaloupées, accent sur le contretemps du dernier temps.
  groove: {
    kick: 'x..x ..x. x... ..x.',
    snare: '.... x... .... x...',
    hat: 'x.x. x.x. x.x. x.x.',
    guitar: 'X..x ..x. x.xx ..X.',
    ringS: 0.6,
  },
  // Rythme « skank » : grosse caisse sur les temps, caisse claire à contretemps.
  thrash: {
    kick: 'x... x... x... x...',
    snare: '..x. ..x. ..x. ..x.',
    hat: 'x.x. x.x. x.x. x.x.',
    guitar: 'X.x. x.x. x.x. x.x.',
    ringS: 0.4,
  },
  // D-beat crasseux, charleston ouvert.
  dbeat: {
    kick: 'x.x. ..x. x.x. ..x.',
    snare: '.... x... .... x...',
    hat: 'o.o. o.o. o.o. o.o.',
    guitar: 'X.x. x.x. X.x. x.x.',
    ringS: 0.4,
  },
  // Mécanique : grosse caisse à chaque temps, charleston à contretemps.
  industrial: {
    kick: 'x... x... x... x...',
    snare: '.... x... .... x...',
    hat: '..x. ..x. ..x. ..x.',
    guitar: 'x.x. x... x.xx x...',
    ringS: 0.4,
  },
  // Riffs désaxés, guitare et grosse caisse calées l'une sur l'autre, caisse claire en demi-temps.
  djent: {
    kick: 'x..x ..x. .x.. x.x.',
    snare: '.... .... x... ....',
    hat: 'x... x... x... x...',
    guitar: 'x..x ..x. .x.. x.X.',
    ringS: 0.5,
  },
  // Blast beat et trémolo continu.
  black: {
    kick: 'x.x. x.x. x.x. x.x.',
    snare: '.x.x .x.x .x.x .x.x',
    hat: 'x.x. x.x. x.x. x.x.',
    guitar: 'tttt tttt tttt tttt',
    ringS: 0.3,
  },
  // Double pédale continue, accords étouffés en rafale.
  death: {
    kick: 'xxxx xxxx xxxx xxxx',
    snare: '.... x... .... x...',
    hat: 'x.x. x.x. x.x. x.x.',
    guitar: 'Xxxx xxxx Xxxx xx.x',
    ringS: 0.35,
  },
}

/** Motif d'un instrument, ramené à ses seize pas. */
export function steps(pattern: string): string {
  const compact = pattern.replace(/\s/g, '')
  if (compact.length !== STEPS_PER_BAR) {
    throw new RangeError(`Motif de ${compact.length} pas au lieu de ${STEPS_PER_BAR} : ${pattern}`)
  }
  return compact
}
