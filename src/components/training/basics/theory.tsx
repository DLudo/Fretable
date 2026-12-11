import type { ReactNode } from 'react'

import { NOTATION } from '@/game/config'
import { noteName } from '@/game/music/notes'
import { pitchClassAt, STANDARD_TUNING } from '@/game/music/tuning'
import {
  MARKER_FRETS,
  markerNaturals,
  naturalLadder,
  octaveAbove,
  openStrings,
  twinOf,
  type LessonId,
  type PlacedNote,
} from '@/game/training'
import { FormulaStrip } from '../FormulaStrip'
import type { NeckLabel, NeckLabelTone, NeckLink } from '../NeckLabels'
import { NeckIllustration } from '../NeckIllustration'

/**
 * Contenu des vues d'explication du Learning basics : un texte court et, sur
 * le manche, les notes du principe nommées. Toutes les étiquettes sont
 * calculées une fois, hors du rendu (le calque du manche ne se redessine pas).
 */

const name = (note: Pick<PlacedNote, 'pc'>) => noteName(note.pc, NOTATION)

const label = (note: PlacedNote, tone: NeckLabelTone = 'main', delay = 0): NeckLabel => ({
  key: `${note.stringIndex}:${note.fret}`,
  stringIndex: note.stringIndex,
  fret: note.fret,
  text: name(note),
  tone,
  delay,
})

const link = (from: PlacedNote, to: PlacedNote, tone: NeckLink['tone'] = 'main', delay = 0) => ({
  key: `${from.stringIndex}:${from.fret}>${to.stringIndex}:${to.fret}`,
  from,
  to,
  tone,
  delay,
})

/** Une note mise en relief dans le texte. */
function N({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-foreground">{children}</strong>
}

/* — 1. Cordes à vide — */

const OPEN = openStrings()
const OPEN_LABELS = OPEN.map((note, i) => label(note, 'main', 0.15 + i * 0.08))
const ENGLISH = ['E', 'A', 'D', 'G', 'B', 'E']

function OpenStrings() {
  return (
    <>
      <Prose>
        <p>
          Avant même de poser un doigt, la guitare connaît six notes : celles de ses cordes jouées à
          vide. De la plus grave, la plus épaisse, à la plus aiguë, l’accordage standard les égrène
          ainsi : <N>Mi, La, Ré, Sol, Si, Mi</N>, soit <N>E A D G B E</N> en notation anglaise.
        </p>
        <p>
          À l’écran, le manche se lit comme une tablature : la corde la plus aiguë en haut, la plus
          grave en bas. Les deux Mi, aux deux bords, portent le même nom à deux octaves d’écart.
        </p>
      </Prose>
      <NeckIllustration labels={OPEN_LABELS} />
      <ul className="flex flex-wrap justify-center gap-2" aria-label="Cordes à vide">
        {OPEN.map((note, i) => (
          <li
            key={note.stringIndex}
            className="flex items-baseline gap-1.5 rounded-md border border-border px-2.5 py-1 text-sm short:py-0.5 short:text-xs"
          >
            <span className="text-xs text-muted-foreground tabular-nums">{6 - i}</span>
            <span className="font-semibold">{STANDARD_TUNING.strings[i].name}</span>
            <span className="text-muted-foreground">{ENGLISH[i]}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/* — 2. Intervalles — */

/** La gamme de Do, de Do à Do : la formule ton, ton, demi-ton, ton, ton, ton, demi-ton. */
const C_MAJOR = [0, 2, 4, 5, 7, 9, 11, 0].map((pc) => ({ pc: pc as PlacedNote['pc'] }))
const LOW_E = naturalLadder(0)
const LOW_E_LABELS = LOW_E.map((note, i) => label(note, 'main', 0.15 + i * 0.07))
/** Les deux demi-tons de la corde : Mi–Fa et Si–Do, qui se touchent. */
const HALF_STEPS = [
  link(LOW_E[0], LOW_E[1], 'accent', 0.7),
  link(LOW_E[4], LOW_E[5], 'accent', 0.8),
]

function Intervals() {
  return (
    <>
      <Prose>
        <p>
          Sur le manche, chaque case fait monter la note d’un <N>demi-ton</N> ; deux cases font un{' '}
          <N>ton</N>. Entre les sept notes naturelles, l’écart n’est pas toujours le même : la gamme
          de Do suit la formule <N>ton, ton, demi-ton, ton, ton, ton, demi-ton</N>.
        </p>
        <p>
          Deux paires seulement se touchent, sans case entre elles : <N>Mi–Fa</N> et <N>Si–Do</N>.
          Partout ailleurs, une note altérée se glisse entre deux naturelles. Sur la corde de Mi
          grave, la formule se lit à même le bois : Fa à la case 1, Sol à la 3, La à la 5, Si à la
          7, Do à la 8, Ré à la 10, et Mi de nouveau à la 12.
        </p>
      </Prose>
      <FormulaStrip notes={C_MAJOR} />
      <NeckIllustration labels={LOW_E_LABELS} links={HALF_STEPS} />
    </>
  )
}

/* — 3. Octaves — */

const at = (stringIndex: number, fret: number): PlacedNote => ({
  stringIndex,
  fret,
  pc: pitchClassAt(STANDARD_TUNING, stringIndex, fret),
})
/** Le Sol de la case 3 du Mi grave, et le Mi de la case 7 du La, avec leurs octaves. */
const OCTAVE_PAIRS = [at(0, 3), at(1, 7)].map((root) => ({ root, octave: octaveAbove(root) }))
const OCTAVE_LABELS = OCTAVE_PAIRS.flatMap(({ root, octave }, i) => [
  label(root, 'main', 0.15 + i * 0.35),
  label(octave, 'main', 0.35 + i * 0.35),
])
const OCTAVE_LINKS = OCTAVE_PAIRS.map(({ root, octave }, i) =>
  link(root, octave, 'main', 0.3 + i * 0.35),
)

function Octaves() {
  const [sol, mi] = OCTAVE_PAIRS
  return (
    <>
      <Prose>
        <p>
          Douze cases plus loin, la note revient une <N>octave</N> plus haut : même nom, plus aiguë.
          Mais l’octave se cache aussi tout près, sur une autre corde.
        </p>
        <p>
          Depuis les cordes de Mi grave et de La, monte de <N>deux cordes</N> vers l’aigu et avance
          de <N>deux cases</N> : tu retombes sur la même note. Le {name(sol.root)} de la case{' '}
          {sol.root.fret} du Mi grave se retrouve à la case {sol.octave.fret} du Ré ; le{' '}
          {name(mi.root)} de la case {mi.root.fret} du La, à la case {mi.octave.fret} du Sol.
          Connaître ses notes sur les deux cordes graves, c’est donc les connaître aussi sur celles
          de Ré et de Sol.
        </p>
        <p className="text-sm">
          Plus haut, le Si décale la forme d’une case : depuis le Ré ou le Sol, l’octave est trois
          cases plus loin.
        </p>
      </Prose>
      <NeckIllustration labels={OCTAVE_LABELS} links={OCTAVE_LINKS} />
    </>
  )
}

/* — 4. 5e case — */

const TWINS = [1, 2, 3, 4, 5].map((stringIndex) => ({
  open: OPEN[stringIndex],
  twin: twinOf(stringIndex),
}))
const TWIN_LABELS = TWINS.flatMap(({ open, twin }, i) => {
  const tone = twin.fret === 4 ? 'accent' : 'main'
  return [label(open, tone, 0.15 + i * 0.12), label(twin, tone, 0.3 + i * 0.12)]
})
const TWIN_LINKS = TWINS.map(({ open, twin }, i) =>
  link(twin, open, twin.fret === 4 ? 'accent' : 'main', 0.25 + i * 0.12),
)

function FifthFret() {
  return (
    <>
      <Prose>
        <p>
          Chaque corde est accordée une <N>quarte</N> au-dessus de la précédente : cinq demi-tons,
          cinq cases. La note d’une corde à vide se retrouve donc à la <N>5e case</N> de la corde du
          dessous, la plus grave : le La à la 5e case du Mi grave, le Ré à la 5e du La, le Sol à la
          5e du Ré, le Mi aigu à la 5e du Si. C’est le principe de base de l’accordage à l’oreille :
          la 5e case et la corde à vide du dessus doivent sonner à l’unisson.
        </p>
        <p>
          Une seule exception, le <N>Si</N> : entre Sol et Si, il n’y a qu’une tierce majeure,
          quatre demi-tons. Le Si à vide se retrouve donc à la <N>4e case</N> du Sol.
        </p>
      </Prose>
      <NeckIllustration labels={TWIN_LABELS} links={TWIN_LINKS} />
    </>
  )
}

/* — 5. Repères — */

const MARKER_FRET_LIST: readonly number[] = MARKER_FRETS
/** Les repères, case après case ; la 5e et la 12e, entièrement naturelles, en relief. */
const MARKER_LABELS = markerNaturals().map((note) =>
  label(
    note,
    note.fret === 5 || note.fret === 12 ? 'main' : 'soft',
    0.1 + MARKER_FRET_LIST.indexOf(note.fret) * 0.12,
  ),
)
const FIFTH_NAMES = markerNaturals()
  .filter((note) => note.fret === 5)
  .map(name)
  .join(', ')

function Markers() {
  return (
    <>
      <Prose>
        <p>
          Les points incrustés sur la touche, aux cases <N>3, 5, 7 et 9</N>, puis le{' '}
          <N>double point de la 12</N>, sont tes balises. Le double point marque l’octave : à la 12e
          case, chaque corde rejoue sa note à vide, une octave plus haut.
        </p>
        <p>
          Les autres servent d’amers : retiens les notes naturelles qui tombent sur ces repères, et
          tu sauras te situer d’un coup d’œil. La <N>5e case</N> est la plus précieuse : toutes ses
          notes sont naturelles, du grave à l’aigu {FIFTH_NAMES}.
        </p>
      </Prose>
      <NeckIllustration labels={MARKER_LABELS} scale={0.72} />
    </>
  )
}

/** Paragraphes d'une explication, à la mesure d'une lecture confortable. */
function Prose({ children }: { children: ReactNode }) {
  return (
    <div className="flex max-w-3xl flex-col gap-3 text-base leading-relaxed text-muted-foreground text-pretty short:gap-1.5 short:text-sm short:leading-snug">
      {children}
    </div>
  )
}

const BODIES: Record<LessonId, () => ReactNode> = {
  'open-strings': OpenStrings,
  intervals: Intervals,
  octaves: Octaves,
  'fifth-fret': FifthFret,
  markers: Markers,
}

/** Le corps de l'explication d'un principe : son texte, puis le manche. */
export function TheoryBody({ lesson }: { lesson: LessonId }): ReactNode {
  const Body = BODIES[lesson]
  return <Body />
}
