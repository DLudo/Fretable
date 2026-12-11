import { type ReactNode } from 'react'
import { AnimatePresence, useReducedMotion } from 'motion/react'
import { ArrowRight, Play, RotateCcw, SlidersHorizontal } from 'lucide-react'

import {
  clockResolutionOf,
  formatClock,
  formatDurationWords,
  formatSeconds,
} from '@/components/game/hud'
import { CoinBalance, CoinConversion } from '@/components/game/coins'
import { ActiveItems } from '@/components/inventory/ActiveItems'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import type { CoinReceipt } from '@/game/coins'
import { NOTATION } from '@/game/config'
import { levelRules, type LevelRule } from '@/components/game/level-rules'
import { rateGame } from '@/game/engine/rating'
import { isUntimed, livesLeft } from '@/game/engine/modifiers'
import { gameReactionMs, playedMs } from '@/game/engine/selectors'
import { remainingMs } from '@/game/engine/useCountdown'
import type { GameState } from '@/game/engine/types'
import { noteName } from '@/game/music/notes'
import { cn } from '@/lib/utils'
import { HomeAction, KeyboardMap, Panel, PresenceLayer, ScoreLine, Stat } from './panel'
import { blurThen, ENTER, LEAVE } from './transitions'
import { RatingStars } from './RatingStars'

export interface LevelOverlayProps {
  state: GameState
  /** `false` tant que la dernière révélation se joue (délai de fin géré par le parent). */
  visible: boolean
  /** Pièces créditées pour la partie finie (conversion du score, prime d'étoiles). */
  coins?: CoinReceipt | null
  /** Gardien déjà vaincu : le panneau de départ dit que son butin est remporté. */
  looted?: boolean
  /** Lampes en surchauffe : le score affiché de la partie est multiplié (1 : aucun effet). */
  scoreBoost?: number
  /** Titre de la partie (niveau et rang de la partie) ; par défaut, celui du niveau. */
  title?: string
  /** Règles propres à la partie (l'allure de l'arcade), annoncées avant celles du niveau. */
  rules?: readonly LevelRule[]
  /** Suite proposée sur l'écran de victoire (partie ou niveau suivant, boss), en action principale. */
  next?: NextAction | null
  /** Lance ou relance la partie courante. */
  onStart: () => void
  /** Retour à l'accueil, proposé à la fin de la partie. */
  onHome?: () => void
  /** Retour aux réglages de la séance (Custom practice), proposé à la fin de la partie. */
  onSettings?: () => void
  className?: string
}

const NO_RULES: readonly LevelRule[] = []

/** Suite d'une partie gagnée : son libellé (« Partie suivante »…) et son geste. */
export interface NextAction {
  label: string
  onClick: () => void
}

/**
 * Écrans d'avant et d'après niveau (prêt, réussi, temps écoulé), posés sur le
 * jeu : le parent doit être `relative`. Rien n'est rendu pendant la partie.
 */
export function LevelOverlay({
  state,
  visible,
  coins = null,
  looted = false,
  scoreBoost = 1,
  title,
  rules = NO_RULES,
  next = null,
  onStart,
  onHome,
  onSettings,
  className,
}: LevelOverlayProps): ReactNode {
  const reduceMotion = useReducedMotion()
  const { phase } = state
  // Ni pendant la partie, ni pendant le décompte qui la précède.
  const open = visible && (phase === 'ready' || phase === 'won' || phase === 'lost')

  return (
    <AnimatePresence>
      {open && (
        <PresenceLayer
          key="level-overlay"
          data-slot="level-overlay"
          data-phase={phase}
          className={cn(
            'absolute inset-0 z-50 flex overflow-y-auto bg-background/70 p-4 backdrop-blur-sm',
            className,
          )}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: ENTER }}
          exit={{ opacity: 0, transition: LEAVE }}
        >
          {/* Le panneau change sans refaire le fond (réussi → niveau suivant). */}
          <AnimatePresence mode="wait">
            <PresenceLayer
              key={`${state.levelIndex}:${phase}`}
              data-slot="level-overlay-panel"
              className="m-auto w-full max-w-sm"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0, transition: ENTER }}
              exit={
                reduceMotion
                  ? { opacity: 0, transition: LEAVE }
                  : { opacity: 0, scale: 0.98, transition: LEAVE }
              }
            >
              {phase === 'won' ? (
                <WonPanel
                  state={state}
                  title={title ?? state.level.title}
                  coins={coins}
                  scoreBoost={scoreBoost}
                  next={next}
                  onStart={onStart}
                  onHome={onHome}
                  onSettings={onSettings}
                />
              ) : phase === 'lost' ? (
                <LostPanel
                  state={state}
                  coins={coins}
                  scoreBoost={scoreBoost}
                  onStart={onStart}
                  onHome={onHome}
                  onSettings={onSettings}
                />
              ) : (
                <ReadyPanel
                  state={state}
                  title={title ?? state.level.title}
                  looted={looted}
                  rules={rules}
                  onStart={onStart}
                />
              )}
            </PresenceLayer>
          </AnimatePresence>
        </PresenceLayer>
      )}
    </AnimatePresence>
  )
}

interface PanelProps {
  state: GameState
  onStart: () => void
}

interface EndPanelProps extends PanelProps {
  coins: CoinReceipt | null
  scoreBoost: number
  onHome?: () => void
  onSettings?: () => void
}

/** Retour aux réglages de la séance (Custom practice), parmi les actions d'un écran de fin. */
function SettingsAction({ onSettings }: { onSettings: () => void }) {
  return (
    <Button variant="outline" className="w-full" onClick={blurThen(onSettings)}>
      <SlidersHorizontal />
      Modifier la séance
    </Button>
  )
}

/** Conversion en pièces : après les étoiles sur une victoire, d'emblée sinon (s). */
const COINS_AFTER_STARS = 1
const COINS_AFTER_PANEL = 0.45

function ReadyPanel({
  state,
  title,
  looted,
  rules,
  onStart,
}: PanelProps & { title: string; looted: boolean; rules: readonly LevelRule[] }) {
  const { level } = state
  return (
    <Panel
      title={title}
      description={
        isUntimed(level)
          ? `Trouve ${level.targetCount} notes, chacune avant que son anneau ne se vide.`
          : `Trouve ${level.targetCount} notes en ${formatDurationWords(level.durationMs)}.`
      }
      actions={
        <>
          <Button size="lg" className="w-full" autoFocus onClick={blurThen(onStart)}>
            <Play />
            Commencer
          </Button>
          <p className="text-xs text-muted-foreground pointer-coarse:hidden short:hidden">
            ou appuie sur <Kbd>Entrée</Kbd>
          </p>
        </>
      }
    >
      <div
        data-slot="level-overlay-controls"
        className="flex flex-col gap-3 text-sm text-muted-foreground"
      >
        <LevelRulesList rules={[...rules, ...levelRules(level, { looted })]} />
        <p className="pointer-coarse:hidden short:hidden">
          Clique sur le piano ou joue au clavier :
        </p>
        <p className="hidden pointer-coarse:block">Touche le piano pour répondre.</p>
        <KeyboardMap />
        <ActiveItems className="mt-1" />
        <CoinBalance className="mt-1" />
      </div>
    </Panel>
  )
}

/** Règles propres au niveau (gardien, ressorts), annoncées avant la partie. */
function LevelRulesList({ rules }: { rules: readonly LevelRule[] }) {
  if (rules.length === 0) return null
  return (
    <ul data-slot="level-overlay-rules" className="flex flex-col gap-1.5">
      {rules.map(({ id, icon: Icon, title, text, fire }) => (
        <li
          key={id}
          data-rule={id}
          className={cn(
            'flex items-start gap-2.5 rounded-lg border p-2.5 text-foreground',
            fire ? 'border-combo-fire/40 bg-combo-fire/10' : 'bg-muted/40',
          )}
        >
          <Icon
            aria-hidden
            className={cn(
              'mt-0.5 size-4 shrink-0',
              fire ? 'text-combo-fire' : 'text-muted-foreground',
            )}
          />
          <p className="text-xs leading-snug">
            <strong className="font-semibold">{title}.</strong> {text}
          </p>
        </li>
      ))}
    </ul>
  )
}

function WonPanel({
  state,
  title,
  coins,
  scoreBoost,
  next,
  onStart,
  onHome,
  onSettings,
}: EndPanelProps & { title: string; next: NextAction | null }) {
  const { level, endedAt } = state
  // Temps de jeu, pauses déduites, à la précision du minuteur figé du HUD :
  // les deux totalisent la durée du niveau (temps accordé en plus).
  const elapsed = playedMs(state)
  const reactionMs = gameReactionMs(state.results)
  const resolution = clockResolutionOf(remainingMs(state, endedAt ?? 0), 'ceil')
  return (
    <Panel
      title={'Partie gagnée\u00a0!'}
      description={`${title} · ${level.targetCount} notes trouvées`}
      actions={
        next ? (
          <>
            <Button size="lg" className="w-full" autoFocus onClick={blurThen(next.onClick)}>
              {next.label}
              <ArrowRight />
            </Button>
            {/* Côte à côte : deux actions secondaires sur une seule ligne. */}
            <div className="flex w-full gap-2">
              <Button variant="outline" className="flex-1" onClick={blurThen(onStart)}>
                <RotateCcw />
                Rejouer
              </Button>
              {onHome && <HomeAction onHome={onHome} variant="outline" className="flex-1" />}
            </div>
          </>
        ) : (
          <>
            <Button size="lg" className="w-full" autoFocus onClick={blurThen(onStart)}>
              <RotateCcw />
              Rejouer
            </Button>
            {onSettings && <SettingsAction onSettings={onSettings} />}
            {onHome && <HomeAction onHome={onHome} />}
          </>
        )
      }
    >
      {/* Étoiles au-dessus du score ; sur écran peu haut, à sa droite pour gagner une ligne. */}
      <div
        data-slot="level-overlay-result"
        className={cn(
          'flex flex-col gap-4 compact:flex-row-reverse compact:items-center compact:justify-between',
          !coins && 'mb-4',
        )}
      >
        <RatingStars rating={rateGame(state)} />
        <ScoreLine score={state.score * scoreBoost} />
      </div>
      {coins && (
        <CoinConversion
          receipt={coins}
          delay={COINS_AFTER_STARS}
          className="mt-3 mb-4 compact:mt-2 compact:mb-3"
        />
      )}
      <dl data-slot="level-overlay-stats" className="grid grid-cols-4 divide-x rounded-lg border">
        {/* Tronqué : avec le minuteur du HUD (arrondi au-dessus), le total fait la durée du niveau. */}
        <Stat label="Temps" value={formatClock(elapsed, 'floor', resolution)} />
        <Stat label="Réaction" value={reactionMs === null ? '—' : formatSeconds(reactionMs)} />
        <Stat label="Erreurs" value={state.mistakes} />
        {/* Libellé court : quatre colonnes tiennent sur une ligne, même sur téléphone. */}
        <Stat label="Série max" value={state.bestStreak} />
      </dl>
    </Panel>
  )
}

function LostPanel({ state, coins, scoreBoost, onStart, onHome, onSettings }: EndPanelProps) {
  const { level, correctCount, lastResult } = state
  // Note restée sans réponse à la fin du temps : on la nomme, pour que l'essai serve.
  // Une note du parcours de gamme manquée par son anneau n'est pas celle du temps écoulé.
  const missed =
    lastResult?.guess === null && lastResult.bonus !== 'scale' ? lastResult.challenge : null
  // Niveau à vies : la dernière erreur permise a mis fin à la partie avant le temps.
  const outOfLives = livesLeft(state) === 0
  return (
    <Panel
      title={outOfLives ? 'Plus de vies' : 'Temps écoulé'}
      description={`${correctCount} / ${level.targetCount} notes trouvées`}
      describeContent
      actions={
        <>
          <Button size="lg" className="w-full" autoFocus onClick={blurThen(onStart)}>
            <RotateCcw />
            Réessayer
          </Button>
          {onSettings && <SettingsAction onSettings={onSettings} />}
          {onHome && <HomeAction onHome={onHome} />}
        </>
      }
    >
      <ScoreLine
        score={state.score * scoreBoost}
        className={missed && !coins ? 'mb-2' : undefined}
      />
      {coins && (
        <CoinConversion
          receipt={coins}
          delay={COINS_AFTER_PANEL}
          className={cn('mt-3', missed && 'mb-3')}
        />
      )}
      {missed && (
        <p data-slot="level-overlay-missed" className="text-sm text-muted-foreground">
          La note était{' '}
          <strong data-slot="level-overlay-missed-note" className="font-semibold text-foreground">
            {noteName(missed.pc, NOTATION)}
          </strong>
        </p>
      )}
    </Panel>
  )
}
