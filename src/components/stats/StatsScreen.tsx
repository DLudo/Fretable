import { useCallback, useId, useMemo, useState, type ReactNode } from 'react'
import { Play } from 'lucide-react'

import { Fretboard } from '@/components/game/fretboard'
import { formatSeconds } from '@/components/game/hud'
import { Stat } from '@/components/game/overlays/panel'
import { SubScreen } from '@/components/screen'
import { Button } from '@/components/ui/button'
import { createNeckLayout, type NeckLayout } from '@/game/fretboard/geometry'
import type { BoardProjection } from '@/game/fretboard/projection'
import { STATS_RULES } from '@/game/config'
import { LEVELS } from '@/game/levels/levels'
import { STANDARD_TUNING } from '@/game/music/tuning'
import {
  boardPositions,
  masteryMap,
  positionKey,
  summarize,
  useFretboardStats,
  weakestPositions,
  type BoardPosition,
  type Mastery,
  type MasteryLevel,
} from '@/game/stats'
import { FretboardHeatmap } from './FretboardHeatmap'
import { formatPercent, heatColor, LEVEL_LABEL, masteryFacts, positionName } from './heatmap'

export interface StatsScreenProps {
  /** Retour à l'accueil (bouton, ou touche Échap). */
  onBack: () => void
  /** Lance une partie (carte encore vierge). */
  onPlay: () => void
}

/** Cases fragiles proposées sous la carte, de la plus faible à la moins faible. */
const WEAKEST_SHOWN = 3

/** Légende de la carte : les parties (classiques) sur lesquelles elle se fonde. */
function windowCaption(games: number): string {
  if (games === 0) return `Sur tes ${STATS_RULES.games} dernières parties`
  if (games === 1) return 'D’après ta dernière partie'
  return `D’après tes ${games} dernières parties`
}

/**
 * Statistiques du joueur : sa progression sur le manche. Une carte de chaleur
 * colore chaque case selon sa maîtrise (réussite et vitesse de ses réponses
 * dans ses dernières parties classiques, `STATS_RULES.games` au plus), du
 * rouge des cases fragiles au vert des cases maîtrisées ; un bilan chiffré de
 * ces parties la précède, le détail d'une case la suit. La carte reflète ainsi
 * le niveau du moment : un angle mort comblé depuis longtemps n'y pèse plus.
 */
export function StatsScreen({ onBack, onPlay }: StatsScreenProps): ReactNode {
  const stats = useFretboardStats()
  const layout = useMemo(() => createNeckLayout({ tuning: STANDARD_TUNING }), [])
  const positions = useMemo(() => boardPositions(LEVELS), [])
  const masteries = useMemo(() => masteryMap(stats), [stats])
  const summary = useMemo(() => summarize(stats, positions), [stats, positions])
  const weakest = useMemo(
    () => weakestPositions(stats, positions, WEAKEST_SHOWN),
    [stats, positions],
  )
  const [selected, setSelected] = useState<BoardPosition | null>(null)
  const titleId = useId()

  const overlay = useCallback(
    (projection: BoardProjection) => (
      <FretboardHeatmap
        layout={layout}
        projection={projection}
        positions={positions}
        masteries={masteries}
        selected={selected}
        onSelect={setSelected}
      />
    ),
    [layout, positions, masteries, selected],
  )

  return (
    <SubScreen slot="stats-screen" title="Statistiques" onBack={onBack}>
      <div className="mx-auto flex max-w-5xl flex-col gap-6 short:gap-2.5">
        <dl
          data-slot="stats-summary"
          // Sur écran bas, le bilan se resserre pour laisser la hauteur à la carte.
          className="grid grid-cols-2 divide-x rounded-lg border sm:grid-cols-4 short:[&_dd]:text-base short:[&>div]:py-1.5"
        >
          <Stat label="Réponses" value={summary.answers} />
          <Stat
            label="Réussite"
            value={summary.accuracy === null ? '—' : formatPercent(summary.accuracy)}
          />
          <Stat
            label="Temps moyen"
            value={summary.averageMs === null ? '—' : formatSeconds(summary.averageMs)}
          />
          <Stat label="Cases maîtrisées" value={`${summary.mastered} / ${summary.total}`} />
        </dl>

        {summary.answers === 0 && <EmptyNotice onPlay={onPlay} />}

        <section aria-labelledby={titleId} className="flex flex-col gap-3 short:gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2 id={titleId} className="text-lg font-semibold short:text-base">
                Carte du manche
              </h2>
              <p data-slot="stats-window" className="text-xs text-muted-foreground">
                {windowCaption(summary.games)}
              </p>
            </div>
            <HeatLegend />
          </div>
          <Fretboard layout={layout} marker={null} overlay={overlay} />
          <PositionPanel
            layout={layout}
            masteries={masteries}
            selected={selected}
            weakest={weakest}
            onSelect={setSelected}
          />
        </section>
      </div>
    </SubScreen>
  )
}

function EmptyNotice({ onPlay }: { onPlay: () => void }) {
  return (
    <div
      data-slot="stats-empty"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 text-sm"
    >
      <p className="max-w-xl text-muted-foreground">
        Ta carte est encore vierge : chaque réponse en partie classique colorera sa case, du rouge
        des notes fragiles au vert des notes maîtrisées. Seules tes {STATS_RULES.games} dernières
        parties comptent : la carte suit ton niveau du moment.
      </p>
      <Button onClick={onPlay}>
        <Play aria-hidden />
        Jouer
      </Button>
    </div>
  )
}

/** Légende : le dégradé de la maîtrise, et les deux états d'une case pas encore jugée. */
function HeatLegend() {
  return (
    <div
      data-slot="stats-legend"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
    >
      <span className="inline-flex items-center gap-2">
        Fragile
        <span
          aria-hidden
          className="h-2 w-24 rounded-full"
          style={{
            background: `linear-gradient(to right, ${heatColor(0)}, ${heatColor(0.5)}, ${heatColor(1)})`,
          }}
        />
        Maîtrisée
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden
          className="size-3 rounded-full border-[1.5px]"
          style={{
            borderColor: heatColor(0.5),
            background: `color-mix(in oklab, ${heatColor(0.5)} 40%, transparent)`,
          }}
        />
        {LEVEL_LABEL.unsettled}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden
          className="size-2.5 rounded-full border border-dashed border-muted-foreground/50"
        />
        {LEVEL_LABEL.unplayed}
      </span>
    </div>
  )
}

function PositionPanel({
  layout,
  masteries,
  selected,
  weakest,
  onSelect,
}: {
  layout: NeckLayout
  masteries: ReadonlyMap<string, Mastery>
  selected: BoardPosition | null
  weakest: readonly BoardPosition[]
  onSelect: (position: BoardPosition) => void
}) {
  const mastery = selected && masteries.get(positionKey(selected))
  return (
    <div
      data-slot="stats-detail"
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm"
    >
      <p aria-live="polite" className="text-muted-foreground">
        {selected ? (
          <>
            <strong className="font-semibold text-foreground">
              {positionName(layout, selected)}
            </strong>
            {' · '}
            <LevelBadge level={mastery?.level ?? 'unplayed'} score={mastery?.score} />
            {mastery && ` · ${masteryFacts(mastery)}`}
          </>
        ) : (
          'Touche une case du manche pour voir son détail.'
        )}
      </p>
      {weakest.length > 0 && (
        <div data-slot="stats-weakest" className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">À travailler :</span>
          {weakest.map((position) => (
            <Button
              key={positionKey(position)}
              variant="outline"
              size="sm"
              className="short:h-7 short:text-xs"
              onClick={() => onSelect(position)}
            >
              {positionName(layout, position)}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}

function LevelBadge({ level, score }: { level: MasteryLevel; score?: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
      <span
        aria-hidden
        className="size-2.5 rounded-full"
        style={{ background: score === undefined ? 'transparent' : heatColor(score) }}
      />
      {LEVEL_LABEL[level]}
    </span>
  )
}
