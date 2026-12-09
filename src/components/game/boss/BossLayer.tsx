import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { useReducedMotion } from 'motion/react'

import { LootGlyph } from '@/components/game/fretboard/MarkerDot'
import { BOSS_RULES } from '@/game/config'
import {
  bossTravelAt,
  ghostProgress,
  lerpPoint,
  targetOpacity,
  visibleBossNotes,
  type BossHit,
  type BossJudgement,
  type BossNote,
  type BossState,
  type VisibleBossNote,
  useBossSpeed,
} from '@/game/boss'
import type { NeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'

/** Après la fin du combat, les derniers retours se jouent encore (ms). */
const LINGER_MS = 900
/** Durée de l'étiquette de jugement (ms). */
const LABEL_MS = 700
/** Durée du rappel d'une frappe sans effet (« Trop tôt », « Trop tard », « Erreur » sur une note bonus) (ms). */
const HINT_MS = 600

/** Frappe sans jugement : sa raison, et le temps écoulé depuis (ms). */
type Hint = { reason: NonNullable<BossState['lastIgnored']>['reason']; since: number }
const HINT_LABEL: Record<Hint['reason'], string> = {
  early: 'Trop tôt',
  late: 'Trop tard',
  wrong: 'Erreur',
}
const HINT_COLOR: Record<Hint['reason'], string> = {
  early: 'var(--muted-foreground)',
  late: 'var(--muted-foreground)',
  wrong: 'var(--feedback-error)',
}
/** Portée du masque au-dessus du sol et sur les côtés (px) : bien au-delà de l'écran. */
const CLIP_REACH = 10_000
/** Apparition de la cible et de son couloir (ms). */
const APPEAR_MS = 200
/** Halo du fantôme, en rayons de note : le départ se fait sous lui, hors de l'écran. */
const GHOST_HALO = 1.7
/** Fantômes et couloirs des notes en vol après celle à jouer : atténués. */
const UPCOMING_OPACITY = 0.45
/** Une note bonus à venir, elle, reste vive : elle doit sauter aux yeux. */
const UPCOMING_BONUS_OPACITY = 0.85
/** Montée d'un cran des anneaux d'arrivée, à chaque jugement (ms). */
const RANK_EASE_MS = 200
/** Butin : un tour d'orbite autour du fantôme (ms), l'allure du mode classique. */
const LOOT_ORBIT_MS = 2400
/**
 * Rayon de l'orbite du butin, en rayons de note : juste hors du cœur du
 * fantôme, et bien en deçà du couloir voisin, même sur les cases étroites du
 * haut du manche (notes groupées à quelques cases les unes des autres).
 */
const LOOT_ORBIT = 2.3
/** Taille de la pastille du butin, en rayons de note : celle du mode classique. */
const LOOT_SIZE = 1
/**
 * Butin d'une note à venir : presque aussi vif que celui de la note à jouer,
 * pour se repérer de loin, quand son fantôme est encore atténué.
 */
const UPCOMING_LOOT_OPACITY = 0.9
/** Butin remporté : la pastille s'envole en grossissant, puis s'éteint (ms). */
const LOOT_TAKEN_MS = 600

const LABEL: Record<BossJudgement, string> = {
  perfect: 'Parfait',
  great: 'Super',
  good: 'Bien',
  wrong: 'Erreur',
  miss: 'Raté',
}

const COLOR: Record<BossJudgement, string> = {
  perfect: 'var(--triad)',
  great: 'var(--combo)',
  good: 'var(--marker)',
  wrong: 'var(--feedback-error)',
  miss: 'var(--muted-foreground)',
}

/** Notes bonus : le jaune du coup de pouce, pour fantôme, couloir et anneau. */
const BONUS_COLOR = 'var(--assist)'

const isSuccess = (judgement: BossJudgement) =>
  judgement === 'perfect' || judgement === 'great' || judgement === 'good'

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/**
 * Horloge d'affichage : l'instant de chaque image (`performance.now()`) tant
 * qu'il reste avant `runUntil`. Seule cette couche se redessine à chaque image.
 */
function useFrameClock(runUntil: number): number {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    let frame = requestAnimationFrame(function tick(t) {
      setNow(t)
      if (t < runUntil) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [runUntil])
  return now
}

export interface BossLayerProps {
  state: BossState
  layout: NeckLayout
  projection: BoardProjection
  /**
   * Élément posé sous le manche (le piano, sur écran tactile) : les fantômes
   * partent toujours du bas de l'écran, à la même allure, mais restent cachés
   * derrière son boîtier (`piano-case`), du bord haut duquel ils semblent
   * jaillir ; ceux qui montent à côté restent visibles. Absent, rien ne les masque.
   */
  floorRef?: RefObject<HTMLElement | null>
}

/**
 * Couloirs et fantômes du boss final, posés sur le manche (calque `overlay`, en
 * px). Chaque note, sitôt partie, montre sa cible (un anneau) ; son fantôme
 * monte du bas de l'écran le long d'un couloir vertical jusqu'à l'anneau, qu'il
 * touche pile au moment de frapper ; manqué, il le dépasse et s'efface.
 * Plusieurs notes sont en vol à la fois : celle à jouer est au premier plan, les
 * suivantes atténuées. Une étiquette dit le jugement, au-dessus de la révélation.
 * Les notes bonus, plus rapides, sont jaunes. Une frappe sans effet le dit sur
 * la note visée : « Trop tôt » avant sa fenêtre, « Trop tard » sur une note
 * déjà manquée, « Erreur » sur une note bonus, qui se retente une fois.
 */
export function BossLayer({ state, layout, projection, floorRef }: BossLayerProps): ReactNode {
  // Combat suspendu : l'image se fige à l'instant de la suspension.
  const runUntil =
    state.suspendedAt !== null
      ? 0
      : state.phase === 'playing'
        ? Number.POSITIVE_INFINITY
        : state.endedAt !== null
          ? state.endedAt + LINGER_MS
          : 0
  const frameNow = useFrameClock(runUntil)
  const now = state.suspendedAt ?? frameNow
  const reduceMotion = useReducedMotion() ?? false

  // Bas de l'écran, dans le repère du calque : le départ des fantômes. Et le
  // bord haut du sol (piano), sous lequel ils restent cachés.
  const svgRef = useRef<SVGSVGElement>(null)
  const clipId = useId()
  const [bottom, setBottom] = useState(0)
  const [floor, setFloor] = useState<{ x: number; y: number; width: number } | null>(null)
  useLayoutEffect(() => {
    const measure = () => {
      const svg = svgRef.current
      if (!svg) return
      const origin = svg.getBoundingClientRect()
      setBottom(window.innerHeight - origin.top)
      const ground = floorRef?.current
      const box = (
        ground?.querySelector('[data-slot=piano-case]') ?? ground
      )?.getBoundingClientRect()
      setFloor(
        box ? { x: box.left - origin.left, y: box.top - origin.top, width: box.width } : null,
      )
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [projection.width, projection.height, floorRef])

  // Notes en vol et notes jugées le temps de leurs retours ; celle à jouer
  // dessinée en dernier, par-dessus les autres.
  const shown = visibleBossNotes(state, now, Math.max(LABEL_MS, BOSS_RULES.fadeMs))
  // Dernière frappe sans effet, rappelée un instant sur la note qu'elle visait.
  const ignored = state.lastIgnored
  const hintFor =
    ignored && now - ignored.at < HINT_MS ? (state.notes[ignored.index]?.id ?? null) : null
  // « Trop tard » vise une note manquée, parfois déjà effacée : elle reste là
  // le temps du rappel, qui seul s'y voit encore.
  if (ignored?.reason === 'late' && hintFor !== null && !shown.some((v) => v.note.id === hintFor)) {
    const hit = state.hits[ignored.index]
    if (hit) {
      shown.push({ note: state.notes[ignored.index], hit, current: false, rank: -1, hold: null })
    }
  }
  shown.sort((a, b) => Number(a.current) - Number(b.current))

  return (
    <svg
      ref={svgRef}
      data-slot="boss-layer"
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-visible"
      width={projection.width}
      height={projection.height}
    >
      {floor !== null && (
        <defs>
          <clipPath id={clipId}>
            {/* Tout l'écran, moins le boîtier du piano prolongé jusqu'en bas. */}
            <path
              clipRule="evenodd"
              d={`M ${-CLIP_REACH} ${-CLIP_REACH} H ${CLIP_REACH} V ${CLIP_REACH} H ${-CLIP_REACH} Z M ${floor.x} ${floor.y} h ${floor.width} V ${CLIP_REACH} H ${floor.x} Z`}
            />
          </clipPath>
        </defs>
      )}
      <g clipPath={floor !== null ? `url(#${clipId})` : undefined}>
        {shown.map(({ note, hit, current, rank, hold }) => (
          <BossNoteView
            key={note.id}
            note={note}
            hit={hit}
            hold={hold}
            current={current}
            rank={rank}
            // Depuis le dernier jugement, chaque anneau en vol monte d'un cran.
            sinceAdvance={state.lastHit ? now - state.lastHit.at : Number.POSITIVE_INFINITY}
            // « Trop tard » vise une note déjà manquée ; les autres, une note encore à jouer.
            hint={
              note.id === hintFor && ignored && (hit === null) === (ignored.reason !== 'late')
                ? { reason: ignored.reason, since: now - ignored.at }
                : null
            }
            now={now}
            bottom={bottom}
            layout={layout}
            projection={projection}
            reduceMotion={reduceMotion}
          />
        ))}
      </g>
    </svg>
  )
}

function BossNoteView({
  note,
  hit,
  hold,
  current,
  rank,
  sinceAdvance,
  hint,
  now,
  bottom,
  layout,
  projection,
  reduceMotion,
}: {
  note: BossNote
  hit: BossHit | null
  /** Note tenue : maintien en cours et son issue (`null` pour une note ordinaire). */
  hold: VisibleBossNote['hold']
  /** La note à jouer maintenant ; les autres notes en vol sont atténuées. */
  current: boolean
  /** Rang dans la file des notes en vol (0 : à jouer) ; -1 si jugée. */
  rank: number
  /** Temps écoulé depuis le dernier jugement, qui a fait monter la file d'un cran (ms). */
  sinceAdvance: number
  /** Frappe sans effet sur cette note, à rappeler (`null` sinon). */
  hint: Hint | null
  now: number
  /** Bas de l'écran, en px depuis le haut du calque. */
  bottom: number
  layout: NeckLayout
  projection: BoardProjection
  /** Animations réduites : ni onde ni étiquette qui monte, de simples fondus. */
  reduceMotion: boolean
}) {
  // Allure d'une note ordinaire, réglée par le joueur : celle d'un fantôme passé sa cible.
  const overshootMs = bossTravelAt(BOSS_RULES.travelMs, useBossSpeed().percent)
  const r = layout.markerRadius * projection.pxPerMm
  const targetPx = projection.toPx(layout.position(note.stringIndex, note.fret))
  // Départ juste sous le bord de l'écran, halo compris : le fantôme y entre par le bas.
  const launchPx = { x: targetPx.x, y: Math.max(bottom + r * GHOST_HALO, targetPx.y) }

  const appear = clamp01((now - note.launchAt) / APPEAR_MS)
  const since = hit ? now - hit.at : 0
  // Note tenue : en cours de maintien, rien ne s'efface ; son issue venue, tout
  // s'efface à partir de cet instant.
  const holding = hold?.active === true
  const outcome = hold?.outcome ?? null
  const sinceOutcome = outcome ? now - outcome.at : 0
  // Jugée, la note s'efface : couloir et anneau en quelques dixièmes de seconde.
  const fade = holding
    ? 1
    : outcome
      ? clamp01(1 - sinceOutcome / 300)
      : hit
        ? clamp01(1 - since / 300)
        : 1
  const success = hit !== null && isSuccess(hit.judgement)
  const bonus = note.bonus === true
  const tint = bonus ? BONUS_COLOR : 'var(--boss-ghost)'
  // Nightmares Bearer : une case fragile, nimbée de violet (halo du fantôme, anneau d'arrivée).
  const nightmare = note.nightmare === true && !bonus
  const ring = bonus ? BONUS_COLOR : nightmare ? 'var(--boss-violet-vivid)' : 'var(--marker)'

  // Le fantôme : consommé par une frappe ; manqué, il poursuit sa course au-delà
  // de la cible en s'effaçant. Passé sa cible, il file à l'allure d'une note
  // ordinaire : une note bonus, plus rapide, reste ainsi près de son anneau tant
  // que sa fenêtre, plus longue, est ouverte.
  const ghostOpacity =
    hit === null ? 1 : hit.judgement === 'miss' ? clamp01(1 - since / BOSS_RULES.fadeMs) : 0
  const ghostPx = lerpPoint(launchPx, targetPx, ghostProgress(note, now, overshootMs))

  // Note tenue : une traînée épaisse (la largeur du point) court derrière le
  // fantôme, aussi longue que le maintien. Frappée, sa tête reste sur la cible
  // et la traînée s'y engouffre jusqu'au terme ; lâchée, elle se fige et
  // s'efface ; manquée, elle suit le fantôme.
  const holdMs = note.holdMs ?? 0
  const tailAt = outcome?.result === 'dropped' ? outcome.at : now
  const tailPx = lerpPoint(
    launchPx,
    targetPx,
    Math.min(
      1,
      Math.max(
        0,
        ghostProgress({ launchAt: note.launchAt + holdMs, hitAt: note.hitAt + holdMs }, tailAt),
      ),
    ),
  )
  const headPx = hit === null || hit.judgement === 'miss' ? ghostPx : targetPx
  const bodyOpacity = !holdMs
    ? 0
    : hit === null
      ? appear * (current ? 0.95 : 0.75)
      : holding
        ? 0.95
        : outcome?.result === 'dropped'
          ? 0.5 * clamp01(1 - sinceOutcome / BOSS_RULES.fadeMs)
          : hit.judgement === 'miss'
            ? 0.5 * clamp01(1 - since / BOSS_RULES.fadeMs)
            : 0

  // En attente de leur tour, fantôme et couloir des notes suivantes restent en retrait.
  const presence =
    hit === null && !current ? (bonus ? UPCOMING_BONUS_OPACITY : UPCOMING_OPACITY) : 1
  // Anneau d'arrivée : opacité dégressive selon le rang (100, 50, 25 %), qui
  // passe en un bref fondu au cran supérieur à chaque jugement.
  const ringRank =
    rank < 0
      ? 1
      : targetOpacity(rank + 1) +
        (targetOpacity(rank) - targetOpacity(rank + 1)) * clamp01(sinceAdvance / RANK_EASE_MS)

  return (
    <g
      data-slot="boss-note"
      data-hold={hold ? (holding ? 'active' : (outcome?.result ?? 'pending')) : undefined}
      data-judgement={hit?.judgement}
      data-current={current || undefined}
      data-rank={rank >= 0 ? rank : undefined}
      data-string={note.stringIndex}
      data-fret={note.fret}
      data-bonus={bonus || undefined}
      data-nightmare={nightmare || undefined}
      data-hinted={note.hinted || undefined}
    >
      <line
        data-slot="boss-lane"
        x1={launchPx.x}
        y1={launchPx.y}
        x2={targetPx.x}
        y2={targetPx.y}
        stroke={tint}
        strokeOpacity={(bonus ? 0.4 : 0.22) * appear * fade * presence}
        strokeWidth={r * 0.18}
        strokeLinecap="round"
      />
      {bodyOpacity > 0 && (
        // Moins atténuée que les autres notes à venir : un maintien s'annonce de loin.
        <g data-slot="boss-hold-body" opacity={bodyOpacity}>
          {/* Liseré orangé : le feu du maintien, annoncé dès l'approche. */}
          <line
            x1={headPx.x}
            y1={headPx.y}
            x2={tailPx.x}
            y2={tailPx.y}
            stroke="var(--combo-fire)"
            strokeOpacity={holding ? 0.9 : outcome ? 0 : 0.6}
            strokeWidth={r * 2.2}
            strokeLinecap="round"
          />
          <line
            x1={headPx.x}
            y1={headPx.y}
            x2={tailPx.x}
            y2={tailPx.y}
            stroke={holding ? 'var(--combo-fire)' : outcome ? 'var(--muted-foreground)' : tint}
            strokeWidth={r * 1.8}
            strokeLinecap="round"
          />
          {/* Âme de la traînée : un filet clair, qui s'embrase pendant le maintien. */}
          <line
            x1={headPx.x}
            y1={headPx.y}
            x2={tailPx.x}
            y2={tailPx.y}
            stroke={holding ? 'var(--combo-fire-spark)' : 'var(--background)'}
            strokeOpacity={holding ? 0.9 : 0.35}
            strokeWidth={r * 0.6}
            strokeLinecap="round"
          />
        </g>
      )}
      <circle
        data-slot="boss-target"
        cx={targetPx.x}
        cy={targetPx.y}
        // Réussie, la cible s'ouvre comme une onde en s'effaçant (une note tenue, à son terme).
        r={
          r *
          (1 +
            (success && !reduceMotion && !holdMs ? clamp01(since / LABEL_MS) * 0.9 : 0) +
            (outcome?.result === 'held' && !reduceMotion
              ? clamp01(sinceOutcome / LABEL_MS) * 0.9
              : 0))
        }
        fill={ring}
        fillOpacity={(nightmare ? 0.22 : 0.14) * appear * fade * ringRank}
        stroke={hit ? (bonus && success ? BONUS_COLOR : COLOR[hit.judgement]) : ring}
        strokeWidth={r * (current ? 0.26 : 0.2)}
        strokeOpacity={
          appear * ringRank * (success && !holdMs ? clamp01(1 - since / LABEL_MS) : fade)
        }
      />
      {holding && (
        <HoldFire x={targetPx.x} y={targetPx.y} r={r} now={now} reduceMotion={reduceMotion} />
      )}
      {ghostOpacity > 0 && (
        <g data-slot="boss-ghost" opacity={ghostOpacity * presence}>
          <circle
            cx={ghostPx.x}
            cy={ghostPx.y}
            r={r * GHOST_HALO}
            fill={
              bonus ? BONUS_COLOR : nightmare ? 'var(--boss-violet-glow)' : 'var(--marker-halo)'
            }
            opacity={bonus ? 0.3 : nightmare ? 0.6 : 0.45}
          />
          <circle
            cx={ghostPx.x}
            cy={ghostPx.y}
            r={r * 0.9}
            fill={tint}
            // Liseré du fond de page : lisible sur la touche comme hors du manche.
            stroke="var(--background)"
            strokeWidth={r * 0.14}
          />
        </g>
      )}
      {note.loot && (
        <BossLoot
          id={note.loot}
          ghost={ghostPx}
          target={targetPx}
          hit={hit}
          opacity={hit === null ? appear * (current ? 1 : UPCOMING_LOOT_OPACITY) : ghostOpacity}
          now={now}
          r={r}
          reduceMotion={reduceMotion}
        />
      )}
      {hint && (
        <text
          data-slot="boss-hint"
          data-reason={hint.reason}
          x={targetPx.x}
          y={targetPx.y - r * 2.2 - (reduceMotion ? 0 : (hint.since / HINT_MS) * r * 0.8)}
          textAnchor="middle"
          fontSize={Math.max(11, r * 1.05)}
          fontWeight={700}
          fill={HINT_COLOR[hint.reason]}
          opacity={clamp01(1 - hint.since / HINT_MS)}
          stroke="var(--background)"
          strokeWidth={Math.max(2, r * 0.25)}
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          {HINT_LABEL[hint.reason]}
        </text>
      )}
      {outcome && sinceOutcome < LABEL_MS && (
        <text
          data-slot="boss-hold-label"
          data-result={outcome.result}
          x={targetPx.x}
          y={targetPx.y - r * 3.4 - (reduceMotion ? 0 : (sinceOutcome / LABEL_MS) * r * 1.2)}
          textAnchor="middle"
          fontSize={Math.max(12, r * 1.35)}
          fontWeight={800}
          fill={outcome.result === 'held' ? 'var(--combo-fire)' : 'var(--feedback-error)'}
          opacity={clamp01(1 - sinceOutcome / LABEL_MS)}
          stroke="var(--background)"
          strokeWidth={Math.max(2, r * 0.3)}
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          {outcome.result === 'held' ? 'Tenu !' : 'Lâché'}
        </text>
      )}
      {hit && since < LABEL_MS && !outcome && (
        <text
          data-slot="boss-label"
          x={targetPx.x}
          // Au-dessus de la révélation de la note (étiquette centrée sur la cible).
          y={targetPx.y - r * 3.4 - (reduceMotion ? 0 : (since / LABEL_MS) * r * 1.2)}
          textAnchor="middle"
          fontSize={Math.max(12, r * 1.35)}
          fontWeight={800}
          fill={bonus && success ? BONUS_COLOR : COLOR[hit.judgement]}
          opacity={clamp01(1 - since / LABEL_MS)}
          stroke="var(--background)"
          strokeWidth={Math.max(2, r * 0.3)}
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          {bonus && success ? `Bonus ×${hit.multiplier}` : LABEL[hit.judgement]}
        </text>
      )}
    </g>
  )
}

/** Position de la pastille du butin sur son orbite à l'instant `at`, autour de `center`. */
function lootOffset(at: number, r: number, reduceMotion: boolean): { x: number; y: number } {
  // Animations réduites : immobile, en haut à droite du fantôme, comme en partie classique.
  const angle = reduceMotion ? -Math.PI / 4 : (at / LOOT_ORBIT_MS) * Math.PI * 2 - Math.PI / 2
  return { x: Math.cos(angle) * r * LOOT_ORBIT, y: Math.sin(angle) * r * LOOT_ORBIT }
}

/**
 * Butin d'une note du boss : la pastille du consommable gravite autour du
 * fantôme, le langage de la partie classique, et monte avec lui. Remporté (note
 * frappée à temps), elle s'envole de la cible en grossissant ; manqué, elle
 * suit le fantôme qui s'efface ; sur une fausse note, elle s'éteint avec lui.
 * Calculée à chaque image, sans rotation : l'icône reste droite.
 */
function BossLoot({
  id,
  ghost,
  target,
  hit,
  opacity,
  now,
  r,
  reduceMotion,
}: {
  id: NonNullable<BossNote['loot']>
  ghost: { x: number; y: number }
  target: { x: number; y: number }
  hit: BossHit | null
  /** Opacité tant qu'il n'est pas remporté (celle du fantôme, ou presque). */
  opacity: number
  now: number
  r: number
  reduceMotion: boolean
}) {
  if (hit?.loot) {
    const t = clamp01((now - hit.at) / LOOT_TAKEN_MS)
    if (t >= 1) return null
    const from = lootOffset(hit.at, r, reduceMotion)
    const rise = reduceMotion ? 0 : r * 3 * (1 - (1 - t) ** 2)
    return (
      <g
        data-slot="boss-loot"
        data-loot-state="taken"
        opacity={1 - t * t}
        transform={`translate(${target.x + from.x} ${target.y + from.y - rise}) scale(${reduceMotion ? 1 : 1 + 0.6 * t})`}
      >
        <LootBadge r={r} id={id} />
      </g>
    )
  }
  if (opacity <= 0) return null
  const offset = lootOffset(now, r, reduceMotion)
  return (
    <g
      data-slot="boss-loot"
      data-loot-state={hit ? 'lost' : 'carried'}
      opacity={opacity}
      transform={`translate(${ghost.x + offset.x} ${ghost.y + offset.y})`}
    >
      <LootBadge r={r} id={id} />
    </g>
  )
}

/**
 * Pastille du butin, cerclée d'un fin liseré clair : sous le manche, sur le
 * noir de la piste, une pastille sombre (cordes neuves) se lirait mal sans lui.
 */
function LootBadge({ r, id }: { r: number; id: NonNullable<BossNote['loot']> }) {
  return (
    <>
      <circle
        r={r * (LOOT_SIZE + 0.16)}
        fill="none"
        stroke="var(--foreground)"
        strokeOpacity={0.6}
        strokeWidth={r * 0.1}
      />
      <LootGlyph r={r * LOOT_SIZE} id={id} />
    </>
  )
}

/** Étincelles autour d'une note tenue, en éventail tournant. */
const FIRE_SPARKS = 16

/**
 * Note tenue en plein maintien : elle brûle sur sa cible, halo orangé qui
 * palpite et gerbe d'étincelles, jusqu'au terme du maintien (dessin à l'image
 * près, sur l'horloge du calque).
 */
function HoldFire({
  x,
  y,
  r,
  now,
  reduceMotion,
}: {
  x: number
  y: number
  r: number
  now: number
  reduceMotion: boolean
}) {
  const throb = reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now / 90)
  return (
    <g data-slot="boss-hold-fire">
      <circle
        cx={x}
        cy={y}
        r={r * 4.2}
        fill="var(--combo-fire-glow)"
        opacity={0.16 + 0.14 * throb}
      />
      <circle cx={x} cy={y} r={r * 2.6} fill="var(--combo-fire-glow)" opacity={0.3 + 0.2 * throb} />
      <circle cx={x} cy={y} r={r * 1.7} fill="var(--combo-fire)" opacity={0.55 + 0.25 * throb} />
      {!reduceMotion &&
        Array.from({ length: FIRE_SPARKS }, (_, k) => {
          const phase = (now / 600 + (k * 7) / FIRE_SPARKS) % 1
          const angle = (k / FIRE_SPARKS) * Math.PI * 2 + now / 800
          const distance = r * (1.1 + 3.2 * phase)
          return (
            <circle
              key={k}
              cx={x + Math.cos(angle) * distance}
              cy={y + Math.sin(angle) * distance}
              r={r * 0.2 * (1 - phase) + r * 0.05}
              fill="var(--combo-fire-spark)"
              opacity={1 - phase}
            />
          )
        })}
      <circle
        cx={x}
        cy={y}
        r={r * 0.95}
        fill="var(--combo-fire)"
        stroke="var(--combo-fire-spark)"
        strokeWidth={r * 0.18}
      />
    </g>
  )
}
