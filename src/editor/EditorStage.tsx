import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'

import { Fretboard } from '@/components/game/fretboard'
import { LootGlyph } from '@/components/game/fretboard/MarkerDot'
import { createNeckLayout, type NeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { itemInfo } from '@/game/items/catalog'
import { noteName } from '@/game/music/notes'
import { pitchClassAt, stringNumber } from '@/game/music/tuning'
import {
  barTicks,
  chordLabel,
  formatPosition,
  snapNearest,
  SONG_FRETS,
  songLoop,
  SONG_PPQ,
  type BossSong,
  type Position,
  type SongNote,
} from '@/game/song'
import { useElementSize } from '@/hooks/useElementSize'
import { cn } from '@/lib/utils'

/** Écart entre le bas du manche (numéros de cases compris) et le haut des couloirs (px). */
const HIT_GAP = 16
/**
 * Lignes de la grille gardées au-dessus de la ligne de frappe, pour voir ce
 * qui vient de passer ; bornées en pixels pour rester lisibles à toutes les
 * échelles, et pour laisser l'essentiel de la vue à ce qui vient.
 */
const PAST = { rows: 3, minPx: 36, maxShare: 0.5 } as const
/** Lignes de subdivision plus serrées que cela (px) : seules mesures et temps restent tracés. */
const MIN_ROW_PX = 5
/** Une note passée reste éclairée sur le manche, le temps d'un éclair, pendant la lecture (ms). */
const FLASH_MS = 260
/** Part de la hauteur de la vue que peut prendre le manche. */
const BOARD_SHARE = 0.34
/** Au-delà de ce déplacement (px), un appui dans les couloirs trace un cadre de sélection. */
const DRAG_PX = 4

/** Façon dont une sélection s'applique : remplacer, ajouter, ou basculer une note. */
export type SelectMode = 'replace' | 'add' | 'toggle'

export interface EditorStageProps {
  song: BossSong
  /** Instant à la ligne de frappe (ticks) : le curseur, ou la tête de lecture. */
  now: number
  playing: boolean
  /** Pas de la grille (ticks). */
  step: number
  /** Échelle du temps : pixels par noire. */
  pxPerBeat: number
  /** Note de la ligne du curseur. */
  activeId: number | null
  /** Notes sélectionnées. */
  selectedIds: ReadonlySet<number>
  /**
   * Sélection dans les couloirs : un cadre tracé en glissant (avec Maj ou
   * Ctrl, il s'ajoute à la sélection), ou une note cliquée avec Maj ou Ctrl.
   */
  onSelect: (ids: ReadonlySet<number>, mode: SelectMode) => void
  /** Clic dans les couloirs : le curseur va à cette ligne. */
  onSeek: (tick: number) => void
  /** Clic sur une case du manche : la note de la ligne s'y pose. */
  onPick: (position: Position) => void
  /** Molette sur la vue (défilement, zoom avec Ctrl). */
  onWheel: (event: WheelEvent) => void
  /**
   * Bouton du milieu maintenu : la partie suit le pointeur, comme une planche
   * saisie à la main. `tick` est l'instant à mettre à la ligne de frappe ;
   * `done` au relâchement.
   */
  onPan: (tick: number, done: boolean) => void
  /** Petit clavier, posé au bas de la vue. */
  piano?: ReactNode
}

/**
 * Vue du haut de l'éditeur : le manche, et sous lui les couloirs des cases
 * où montent les notes, rayés des lignes de la grille (mesures, temps,
 * subdivisions). La ligne de frappe, trois lignes de grille sous le haut des
 * couloirs, est l'instant présent : les notes à venir l'attendent plus bas,
 * celles qui viennent de passer s'estompent au-dessus, et celle de la ligne
 * du curseur s'allume aussi sur sa case.
 */
export function EditorStage({
  song,
  now,
  playing,
  step,
  pxPerBeat,
  activeId,
  selectedIds,
  onSelect,
  onSeek,
  onPick,
  onWheel,
  onPan,
  piano,
}: EditorStageProps) {
  const layout = useMemo(() => createNeckLayout(), [])
  // Main : appui du bouton du milieu, d'où la partie est saisie.
  const grip = useRef<{ pointerId: number; y: number; tick: number } | null>(null)
  const [grabbing, setGrabbing] = useState(false)
  const panTo = (clientY: number, done: boolean) => {
    const held = grip.current
    if (!held) return
    onPan(held.tick - ((clientY - held.y) * SONG_PPQ) / pxPerBeat, done)
  }
  const [stageRef, stage] = useElementSize<HTMLDivElement>()
  const pianoRef = useRef<HTMLDivElement>(null)
  const aspect = layout.viewBox.width / layout.viewBox.height
  const boardMax = stage.height > 0 ? Math.floor(stage.height * BOARD_SHARE * aspect) : 0

  // Molette : écouteur natif, pour pouvoir empêcher le zoom du navigateur (Ctrl).
  const wheel = useRef(onWheel)
  useEffect(() => {
    wheel.current = onWheel
  })
  useEffect(() => {
    const element = stageRef.current
    if (!element) return
    const listener = (event: WheelEvent) => {
      event.preventDefault()
      wheel.current(event)
    }
    element.addEventListener('wheel', listener, { passive: false })
    return () => element.removeEventListener('wheel', listener)
  }, [stageRef])

  const floorRef = piano ? pianoRef : stageRef
  const overlay = useCallback(
    (projection: BoardProjection) => (
      <LanesLayer
        song={song}
        now={now}
        playing={playing}
        step={step}
        pxPerBeat={pxPerBeat}
        activeId={activeId}
        selectedIds={selectedIds}
        layout={layout}
        projection={projection}
        floorRef={floorRef}
        floorKey={`${stage.width}x${stage.height}:${piano ? 1 : 0}`}
        onSelect={onSelect}
        onSeek={onSeek}
        onPick={onPick}
      />
    ),
    [
      song,
      now,
      playing,
      step,
      pxPerBeat,
      activeId,
      selectedIds,
      onSelect,
      layout,
      floorRef,
      stage.width,
      stage.height,
      piano,
      onSeek,
      onPick,
    ],
  )

  return (
    <div
      ref={stageRef}
      data-slot="editor-stage"
      data-grabbing={grabbing || undefined}
      className={cn(
        'relative min-h-0 flex-1 overflow-hidden select-none',
        grabbing && 'cursor-grabbing **:cursor-grabbing!',
      )}
      onPointerDown={(event) => {
        if (event.button !== 1) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        grip.current = { pointerId: event.pointerId, y: event.clientY, tick: now }
        setGrabbing(true)
      }}
      onPointerMove={(event) => {
        if (grip.current?.pointerId === event.pointerId) panTo(event.clientY, false)
      }}
      onPointerUp={(event) => {
        if (grip.current?.pointerId !== event.pointerId) return
        panTo(event.clientY, true)
        grip.current = null
        setGrabbing(false)
      }}
      onPointerCancel={() => {
        grip.current = null
        setGrabbing(false)
      }}
      // Le bouton du milieu ne lance ni le défilement automatique ni le collage du navigateur.
      onMouseDown={(event) => {
        if (event.button === 1) event.preventDefault()
      }}
      onAuxClick={(event) => event.preventDefault()}
    >
      <div className="absolute inset-x-0 top-0 flex justify-center px-32 pt-3">
        <div
          data-slot="editor-board"
          className="relative w-full"
          style={{ maxWidth: boardMax > 0 ? `min(72rem, ${boardMax}px)` : '72rem' }}
        >
          <Fretboard layout={layout} marker={null} overlay={overlay} />
        </div>
      </div>
      {piano && (
        <div
          ref={pianoRef}
          data-slot="editor-piano"
          className="absolute inset-x-0 bottom-0 flex justify-center border-t bg-background/85 px-4 pt-2 pb-3 backdrop-blur-sm"
        >
          <div className="w-full max-w-md">{piano}</div>
        </div>
      )}
    </div>
  )
}

interface LanesLayerProps {
  song: BossSong
  now: number
  playing: boolean
  step: number
  pxPerBeat: number
  activeId: number | null
  selectedIds: ReadonlySet<number>
  layout: NeckLayout
  projection: BoardProjection
  /** Élément dont le bord haut (piano) ou bas (vue) borne les couloirs. */
  floorRef: RefObject<HTMLElement | null>
  /** Change quand la vue ou le piano changent de taille : les bornes se remesurent. */
  floorKey: string
  onSelect: (ids: ReadonlySet<number>, mode: SelectMode) => void
  onSeek: (tick: number) => void
  onPick: (position: Position) => void
}

/** Cadre de sélection en cours : son coin de départ tient à son instant, même si la vue défile. */
interface Marquee {
  pointerId: number
  /** Départ : abscisse (px du calque) et instant (ticks). */
  x0: number
  tick0: number
  /** Pointeur : position dans le calque (px). */
  x: number
  y: number
  /** Écart parcouru depuis l'appui (px), pour distinguer le clic du glissé. */
  travel: number
  additive: boolean
}

function LanesLayer({
  song,
  now,
  playing,
  step,
  pxPerBeat,
  activeId,
  selectedIds,
  layout,
  projection,
  floorRef,
  floorKey,
  onSelect,
  onSeek,
  onPick,
}: LanesLayerProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [bottom, setBottom] = useState(0)
  const [marquee, setMarquee] = useState<Marquee | null>(null)
  useLayoutEffect(() => {
    const measure = () => {
      const svg = svgRef.current
      const floor = floorRef.current
      if (!svg || !floor) return
      const origin = svg.getBoundingClientRect().top
      const box = floor.getBoundingClientRect()
      const piano = floor.dataset.slot === 'editor-piano'
      setBottom((piano ? box.top : box.bottom) - origin)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [floorRef, floorKey, projection.width, projection.height])

  const r = Math.max(7, layout.markerRadius * projection.pxPerMm)
  const pxPerTick = pxPerBeat / SONG_PPQ
  // Haut des couloirs, puis ligne de frappe, quelques lignes plus bas.
  const lanesTop = projection.height + HIT_GAP
  const past = Math.min(
    Math.max(PAST.minPx, (bottom - lanesTop) * PAST.maxShare),
    Math.max(PAST.minPx, PAST.rows * step * pxPerTick),
  )
  const y0 = lanesTop + past
  const yOf = (tick: number) => y0 + (tick - now) * pxPerTick
  const xOfFret = (fret: number) => projection.toPx({ x: layout.fretCenterX(fret), y: 0 }).x
  const x0 = projection.toPx({ x: layout.nut.x1, y: 0 }).x
  const x1 = projection.toPx({ x: layout.frets.at(-1)?.x ?? layout.nut.x1, y: 0 }).x
  const from = now - (past + r * 2) / pxPerTick
  const to = now + Math.max(0, bottom - y0) / pxPerTick
  const visible = (tick: number, length = 0) => tick + length >= from && tick <= to
  const clipTop = lanesTop - r * 1.7
  const clipId = 'editor-lanes-clip'

  // Lignes de la grille : mesures, temps, puis subdivisions, tant qu'elles restent lisibles.
  const bar = barTicks(song)
  const rows = useMemo(() => {
    const lines = new Map<number, 'bar' | 'beat' | 'sub'>()
    const add = (unit: number, kind: 'bar' | 'beat' | 'sub') => {
      if (unit * pxPerTick < MIN_ROW_PX && kind !== 'bar') return
      for (let t = Math.max(0, Math.ceil(from / unit) * unit); t <= to; t += unit) {
        if (!lines.has(t)) lines.set(t, kind)
      }
    }
    add(bar, 'bar')
    if (step <= SONG_PPQ) add(SONG_PPQ, 'beat')
    add(step, 'sub')
    return [...lines]
  }, [bar, step, from, to, pxPerTick])

  const loop = songLoop(song)
  const backing = song.backing
  const chords = (backing?.chords ?? []).filter((c) => visible(c.tick, c.endTick - c.tick))
  const texts = [
    ...(backing?.markers ?? [])
      .filter((m) => !/^loop_(start|end)$/i.test(m.text))
      .map((m) => ({ ...m, kind: 'marker' as const })),
    ...(backing?.keys ?? []).map((k) => ({ ...k, kind: 'key' as const })),
  ].filter((t) => visible(t.tick))
  const notes = song.notes.filter((note) => visible(note.tick, note.holdTicks ?? 0))

  // Sur le manche : la note de la ligne (à l'arrêt), ou celles qui viennent de
  // passer la ligne de frappe (en lecture), le temps d'un éclair.
  const flashTicks = (FLASH_MS / 60_000) * song.bpm * SONG_PPQ
  const onNeck = song.notes.flatMap((note) => {
    if (!playing) return note.tick === now ? [{ note, glow: 1 }] : []
    const since = now - note.tick
    const held = since >= 0 && since <= (note.holdTicks ?? 0)
    if (held) return [{ note, glow: 1 }]
    const after = since - (note.holdTicks ?? 0)
    return after >= 0 && after < flashTicks ? [{ note, glow: 1 - after / flashTicks }] : []
  })

  const tickAt = (y: number) => now + (y - y0) / pxPerTick
  const local = (event: { clientX: number; clientY: number }) => {
    const box = svgRef.current?.getBoundingClientRect()
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) }
  }
  /** Notes dont le point touche le cadre (instants et abscisses), même hors de la vue. */
  const inMarquee = (m: Marquee): Set<number> => {
    const margin = r / pxPerTick
    const [t0, t1] = [Math.min(m.tick0, tickAt(m.y)), Math.max(m.tick0, tickAt(m.y))]
    const [xa, xb] = [Math.min(m.x0, m.x), Math.max(m.x0, m.x)]
    return new Set(
      song.notes
        .filter((note) => {
          const x = xOfFret(note.fret)
          return note.tick >= t0 - margin && note.tick <= t1 + margin && x >= xa - r && x <= xb + r
        })
        .map((note) => note.id),
    )
  }
  const dragging = !playing && marquee !== null && marquee.travel > DRAG_PX
  const pending = dragging ? inMarquee(marquee) : null
  const additive = marquee?.additive ?? false
  const isSelected = (id: number) =>
    pending ? pending.has(id) || (additive && selectedIds.has(id)) : selectedIds.has(id)

  return (
    <svg
      ref={svgRef}
      data-slot="editor-lanes"
      className="absolute inset-0 overflow-visible"
      width={projection.width}
      height={projection.height}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={-10_000} y={clipTop} width={20_000} height={Math.max(0, bottom - clipTop)} />
        </clipPath>
      </defs>

      {/* Zone cliquable des couloirs : le curseur va à la ligne visée. */}
      {!playing && bottom > lanesTop && (
        <rect
          data-slot="editor-lanes-hit"
          x={x0}
          y={lanesTop - r}
          width={Math.max(0, x1 - x0)}
          height={bottom - lanesTop + r}
          fill="transparent"
          style={{ pointerEvents: 'auto', cursor: dragging ? 'crosshair' : 'row-resize' }}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            const { x, y } = local(event)
            setMarquee({
              pointerId: event.pointerId,
              x0: x,
              tick0: tickAt(y),
              x,
              y,
              travel: 0,
              additive: event.shiftKey || event.ctrlKey || event.metaKey,
            })
          }}
          onPointerMove={(event) => {
            if (!marquee || marquee.pointerId !== event.pointerId) return
            const { x, y } = local(event)
            const travel = Math.max(
              marquee.travel,
              Math.hypot(x - marquee.x0, y - yOf(marquee.tick0)),
            )
            setMarquee({ ...marquee, x, y, travel })
          }}
          onPointerUp={(event) => {
            if (!marquee || marquee.pointerId !== event.pointerId) return
            setMarquee(null)
            if (dragging) {
              onSelect(inMarquee(marquee), marquee.additive ? 'add' : 'replace')
              return
            }
            const { x, y } = local(event)
            if (marquee.additive) {
              // Maj ou Ctrl + clic : la note sous le pointeur entre dans la sélection, ou en sort.
              const hit = song.notes.find(
                (note) => Math.hypot(xOfFret(note.fret) - x, yOf(note.tick) - y) <= r * 1.3,
              )
              if (hit) onSelect(new Set([hit.id]), 'toggle')
              return
            }
            onSelect(new Set(), 'replace')
            onSeek(Math.max(0, snapNearest(tickAt(y), step)))
          }}
          onPointerCancel={() => setMarquee(null)}
        />
      )}

      <g clipPath={`url(#${clipId})`} className="pointer-events-none">
        {/* Ce qui vient de passer, au-dessus de la ligne de frappe. */}
        <rect
          data-slot="editor-past"
          x={x0}
          y={lanesTop}
          width={Math.max(0, x1 - x0)}
          height={past}
          fill="var(--foreground)"
          fillOpacity={0.025}
        />

        {/* Couloirs : un par case, à l'aplomb de son milieu. */}
        {Array.from({ length: SONG_FRETS.max - SONG_FRETS.min + 1 }, (_, i) => {
          const x = xOfFret(SONG_FRETS.min + i)
          return (
            <line
              key={i}
              x1={x}
              x2={x}
              y1={lanesTop}
              y2={bottom}
              stroke="var(--foreground)"
              strokeOpacity={0.07}
              strokeWidth={r * 1.6}
            />
          )
        })}

        {/* Lignes de la grille. */}
        {rows.map(([tick, kind]) => {
          const y = yOf(tick)
          return (
            <g key={tick} data-row={kind}>
              <line
                x1={x0}
                x2={x1}
                y1={y}
                y2={y}
                stroke="var(--foreground)"
                strokeOpacity={kind === 'bar' ? 0.38 : kind === 'beat' ? 0.17 : 0.08}
                strokeWidth={kind === 'bar' ? 1.5 : 1}
              />
              {kind === 'bar' && (
                <text
                  x={x1 + 10}
                  y={y + 4}
                  fontSize={11}
                  className="fill-muted-foreground font-mono tabular-nums"
                >
                  {Math.round(tick / bar) + 1}
                </text>
              )}
            </g>
          )
        })}

        {/* Grille d'accords du MIDI : un filet à gauche, le nom à son départ. */}
        {chords.map((chord, i) => {
          const top = Math.max(yOf(chord.tick), clipTop)
          // Nommé à son départ ; l'accord en cours le reste à la ligne de frappe.
          const current = chord.tick <= now && yOf(chord.endTick) > y0 + 14
          const labelY = current ? y0 : yOf(chord.tick)
          const labelled =
            current || (labelY >= lanesTop && labelY <= bottom && yOf(chord.endTick) > labelY + 14)
          return (
            <g key={chord.tick} data-slot="editor-chord">
              <line
                x1={x0 - 8}
                x2={x0 - 8}
                y1={top + 2}
                y2={yOf(chord.endTick) - 2}
                stroke="var(--triad)"
                strokeOpacity={i % 2 === 0 ? 0.55 : 0.3}
                strokeWidth={3}
                strokeLinecap="round"
              />
              {labelled && (
                <text
                  x={x0 - 16}
                  y={labelY + 4}
                  textAnchor="end"
                  fontSize={12}
                  fontWeight={600}
                  className={current ? 'fill-foreground' : 'fill-muted-foreground'}
                >
                  {chordLabel(chord)}
                </text>
              )}
            </g>
          )
        })}

        {/* Sections et gammes du MIDI. */}
        {texts.map((text) => (
          <text
            key={`${text.kind}-${text.tick}-${text.text}`}
            x={x0 - 16}
            y={yOf(text.tick) + (text.kind === 'key' ? 18 : 32)}
            textAnchor="end"
            fontSize={10}
            className="fill-muted-foreground"
          >
            {text.kind === 'key' ? `Gamme : ${text.text}` : text.text}
          </text>
        ))}

        {/* Boucle : là où le combat reprend tant que le boss tient debout. */}
        {loop &&
          (['start', 'end'] as const).map((edge) => {
            const tick = loop[edge]
            if (!visible(tick)) return null
            const y = yOf(tick)
            return (
              <g key={edge} data-slot="editor-loop" data-edge={edge}>
                <line
                  x1={x0 - 4}
                  x2={x1 + 4}
                  y1={y}
                  y2={y}
                  stroke="var(--triad)"
                  strokeWidth={2}
                  strokeDasharray="6 5"
                />
                <text x={x1 + 34} y={y + 4} fontSize={10} className="fill-triad font-medium">
                  {edge === 'start' ? 'Boucle' : 'Fin de boucle'}
                </text>
              </g>
            )
          })}

        {/* Notes posées. */}
        {notes.map((note) => (
          <LaneNote
            key={note.id}
            note={note}
            x={xOfFret(note.fret)}
            y={yOf(note.tick)}
            tailY={note.holdTicks ? yOf(note.tick + note.holdTicks) : null}
            r={r}
            active={note.id === activeId}
            selected={isSelected(note.id)}
            past={note.tick + (note.holdTicks ?? 0) < now}
            layout={layout}
          />
        ))}

        {/* Cadre de sélection. */}
        {dragging && (
          <rect
            data-slot="editor-marquee"
            x={Math.min(marquee.x0, marquee.x)}
            y={Math.min(yOf(marquee.tick0), marquee.y)}
            width={Math.abs(marquee.x - marquee.x0)}
            height={Math.abs(marquee.y - yOf(marquee.tick0))}
            fill="var(--combo)"
            fillOpacity={0.1}
            stroke="var(--combo)"
            strokeOpacity={0.9}
            strokeDasharray="4 3"
          />
        )}
      </g>

      {/* Ligne de frappe : l'instant présent. */}
      <g data-slot="editor-hit-line" className="pointer-events-none">
        <line
          x1={x0 - 4}
          x2={x1 + 4}
          y1={y0}
          y2={y0}
          stroke={playing ? 'var(--combo)' : 'var(--marker)'}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <text
          x={x1 + 10}
          y={y0 - 8}
          fontSize={11}
          className="fill-foreground font-mono tabular-nums"
        >
          {formatPosition(song, Math.max(0, Math.round(now)), step)}
        </text>
      </g>

      {/* Sur le manche : la note de la ligne, ou celles qui sonnent. */}
      <g data-slot="editor-neck-notes" className="pointer-events-none">
        {onNeck.map(({ note, glow }) => {
          const at = projection.toPx(layout.position(note.stringIndex, note.fret))
          const tint = note.bonus ? 'var(--assist)' : 'var(--marker)'
          return (
            <g key={note.id} opacity={glow}>
              <circle cx={at.x} cy={at.y} r={r * 2.1} fill={tint} opacity={0.22} />
              <circle
                cx={at.x}
                cy={at.y}
                r={r}
                fill={tint}
                stroke="var(--background)"
                strokeWidth={r * 0.14}
              />
              <text
                x={at.x}
                y={at.y + r * 0.38}
                textAnchor="middle"
                fontSize={r * 1.0}
                fontWeight={700}
                fill="var(--background)"
              >
                {noteName(pitchClassAt(layout.tuning, note.stringIndex, note.fret))}
              </text>
            </g>
          )
        })}
      </g>

      {/* Cases du manche, cliquables : la note de la ligne s'y pose. */}
      {!playing && (
        <g data-slot="editor-neck-picks">
          {layout.strings.map((string) =>
            Array.from({ length: SONG_FRETS.max - SONG_FRETS.min + 1 }, (_, i) => {
              const fret = SONG_FRETS.min + i
              const at = projection.toPx(layout.position(string.index, fret))
              const pc = pitchClassAt(layout.tuning, string.index, fret)
              return (
                <circle
                  key={`${string.index}:${fret}`}
                  data-string={string.index}
                  data-fret={fret}
                  cx={at.x}
                  cy={at.y}
                  r={r * 1.1}
                  className="fill-foreground opacity-0 transition-opacity hover:opacity-25"
                  style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return
                    event.preventDefault()
                    onPick({ stringIndex: string.index, fret })
                  }}
                >
                  <title>{`${noteName(pc)} · corde ${stringNumber(layout.tuning, string.index)}, case ${fret}`}</title>
                </circle>
              )
            }),
          )}
        </g>
      )}
    </svg>
  )
}

/** Une note dans son couloir : point, numéro de corde, nom, maintien et butin. */
function LaneNote({
  note,
  x,
  y,
  tailY,
  r,
  active,
  selected,
  past,
  layout,
}: {
  note: SongNote
  x: number
  y: number
  tailY: number | null
  r: number
  active: boolean
  selected: boolean
  /** Passée la ligne de frappe : estompée. */
  past: boolean
  layout: NeckLayout
}) {
  const bonus = note.bonus === true
  const tint = bonus ? 'var(--assist)' : 'var(--boss-ghost)'
  const pc = pitchClassAt(layout.tuning, note.stringIndex, note.fret)
  return (
    <g
      data-slot="editor-note"
      data-tick={note.tick}
      data-string={note.stringIndex}
      data-fret={note.fret}
      data-bonus={bonus || undefined}
      data-hold={note.holdTicks || undefined}
      data-active={active || undefined}
      data-selected={selected || undefined}
      data-past={past || undefined}
      opacity={past && !selected ? 0.45 : 1}
    >
      {tailY !== null && (
        <g data-slot="editor-note-hold">
          <line
            x1={x}
            x2={x}
            y1={y}
            y2={tailY}
            stroke="var(--combo-fire)"
            strokeOpacity={0.75}
            strokeWidth={r * 1.7}
            strokeLinecap="round"
          />
          <line
            x1={x}
            x2={x}
            y1={y}
            y2={tailY}
            stroke="var(--combo-fire-spark)"
            strokeOpacity={0.6}
            strokeWidth={r * 0.5}
            strokeLinecap="round"
          />
        </g>
      )}
      {selected && (
        <circle
          data-slot="editor-note-selected"
          cx={x}
          cy={y}
          r={r * 1.55}
          fill="var(--combo)"
          fillOpacity={0.35}
          stroke="var(--combo)"
          strokeWidth={2}
        />
      )}
      {active && (
        <circle cx={x} cy={y} r={r * 1.6} fill="none" stroke="var(--marker)" strokeWidth={2} />
      )}
      <circle cx={x} cy={y} r={r} fill={tint} stroke="var(--background)" strokeWidth={r * 0.14} />
      <text
        x={x}
        y={y + r * 0.38}
        textAnchor="middle"
        fontSize={r * 1.05}
        fontWeight={700}
        fill="var(--background)"
      >
        {stringNumber(layout.tuning, note.stringIndex)}
      </text>
      <text
        x={x + r * (active ? 1.9 : 1.45)}
        y={y + 4}
        fontSize={11}
        fontWeight={active ? 600 : 500}
        className={active ? 'fill-foreground' : 'fill-muted-foreground'}
      >
        {noteName(pc)}
      </text>
      {note.loot && (
        <g transform={`translate(${x - r * 2.2} ${y})`}>
          <LootGlyph r={r * 0.85} id={note.loot} />
          <title>{itemInfo(note.loot).name}</title>
        </g>
      )}
    </g>
  )
}
