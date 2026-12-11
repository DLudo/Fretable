import {
  ASSIST_RULES,
  GUARDIAN_RULES,
  HERO_RULES,
  ITEM_RULES,
  SCALE_RULES,
  TRIAD_RULES,
} from '@/game/config'
import { getLevel, type LevelConfig } from '@/game/levels/levels'
import type { PitchClass } from '@/game/music/notes'
import { shouldOfferAssist } from './assist'
import { heroFactor } from './hero'
import { basePoints, isComboLive, resumeCombo, stepCombo, type ComboStep } from './scoring'
import { activeMs, isUntimed, livesLeft } from './modifiers'
import { deadlineAt, noteDeadlineAt, scaleNoteDeadlineAt, totalDurationMs } from './selectors'
import { canStartTriad, triadMultiplier } from './triad'
import {
  NO_PERKS,
  type GameAction,
  type GameState,
  type GuessResult,
  type ScaleRunState,
  type TriadOutcome,
  type TriadState,
} from './types'
import { applyLoot } from './loot'
import { inDanger } from './danger'

/**
 * État de départ sur le niveau `levelIndex` (index dans `LEVELS`), ou sur
 * `level`, un niveau hors du monde (l'arcade, voir `@/game/arcade`).
 */
export function createInitialState(
  levelIndex = 0,
  level: LevelConfig = getLevel(levelIndex),
): GameState {
  return {
    levelIndex,
    level,
    phase: 'ready',
    challenge: null,
    challengeShownAt: null,
    locked: true,
    correctCount: 0,
    mistakes: 0,
    streak: 0,
    bestStreak: 0,
    comboStreak: 0,
    echoHeld: false,
    score: 0,
    fastStreak: 0,
    combo: null,
    assist: null,
    assistUsed: false,
    bonusTimeMs: 0,
    triad: null,
    triadsStarted: 0,
    triadSlots: [],
    triadCooldown: 0,
    triadIntro: null,
    revival: null,
    revived: false,
    revealFromMs: null,
    forgivenMistakes: 0,
    queue: [],
    pairHalf: null,
    lastTriad: null,
    scaleRun: null,
    lastScaleRun: null,
    scaleReward: null,
    pausedAt: null,
    pausedMs: 0,
    perks: NO_PERKS,
    suspendedAt: null,
    startingAt: null,
    startedAt: null,
    endedAt: null,
    lastResult: null,
    results: [],
  }
}

/**
 * Aura Crusher : la touche `pc`, à l'instant `now`, complète-t-elle la moitié
 * déjà jouée d'une note double ? Il faut l'autre note, dans la fenêtre.
 */
function pairCompletes(half: GameState['pairHalf'], pc: PitchClass, now: number): boolean {
  return half !== null && half.pc !== pc && now - half.at <= HERO_RULES.auraCrusher.windowMs
}

function isExpired(state: GameState, now: number): boolean {
  const deadline = deadlineAt(state)
  return deadline !== null && now >= deadline
}

/**
 * Machine à états du jeu — pure et déterministe.
 * Le hasard et l'horloge sont injectés par les actions (voir `useGame`).
 *
 *   ready ──prepare──▶ starting ──start──▶ playing ──(dernière bonne réponse)──▶ won
 *                                            │
 *                                            └──────────(timeUp)──────────────▶ lost
 *
 * `starting` est le décompte 3, 2, 1 : rien ne se joue, le temps ne court pas.
 * `load` ramène à `ready` sur un autre niveau ; `prepare` et `start` relancent
 * depuis n'importe quelle phase (`start` seul saute le décompte).
 * Le combo (voir `stepCombo`) vit à côté : déclenché par les réponses, épuisé par `comboExpire`.
 * Le coup de pouce (voir `shouldOfferAssist`) aussi : offert après une réponse,
 * il ajoute du temps et impose la même note jusqu'à `ASSIST_RULES.repeats`
 * bonnes réponses, qui ne valent ensemble qu'un cran. La triade (voir
 * `canStartTriad`) arrive avec une note (`next`) : ses trois notes comptent
 * normalement et nourrissent le combo, sans le coup de pouce ; le combo la
 * traverse sans s'éteindre. Réussie, elle ouvre le parcours de gamme
 * (`scaleRun`) : le temps se suspend (`pausedAt`) jusqu'à sa dernière note, ou
 * sa première faute ; sans faute, il reste figé le temps d'annoncer le
 * supplément (`scaleReward`), jusqu'à la note suivante.
 * Pendant toute pause (annonce de triade, parcours), la jauge du combo est
 * figée, puis reprend où elle s'était arrêtée (`resumeCombo`). Les
 * multiplicateurs ne se cumulent jamais.
 * Une suspension (`suspend`, voir `GameState.suspendedAt`) gèle tout, décompte
 * compris : réponses et minuteurs sont ignorés jusqu'à `resume`.
 * Avec le médiator neuf (`perks.revive`), la première défaite n'en est pas une
 * (voir `fail`) : le joueur se relève, et le `next` qui clôt l'annonce relance
 * le temps.
 */
export function gameReducer(state: GameState, action: GameAction): GameState {
  // Partie suspendue : seuls la reprise et un nouveau départ ont un effet.
  if (
    state.suspendedAt !== null &&
    action.type !== 'resume' &&
    action.type !== 'load' &&
    action.type !== 'prepare' &&
    action.type !== 'start'
  ) {
    return state
  }
  switch (action.type) {
    case 'suspend':
      if (state.phase !== 'starting' && state.phase !== 'playing') return state
      return { ...state, suspendedAt: action.now }

    case 'resume':
      return state.suspendedAt === null ? state : resume(state, action.now)

    case 'load':
      return createInitialState(action.levelIndex)

    // Le niveau porté par l'état est conservé (`load` seul en change).
    case 'prepare':
      return {
        ...createInitialState(state.levelIndex, state.level),
        phase: 'starting',
        startingAt: action.now,
        perks: action.perks ?? NO_PERKS,
      }

    case 'start':
      return {
        ...createInitialState(state.levelIndex, state.level),
        phase: 'playing',
        locked: false,
        challenge: action.challenge,
        challengeShownAt: action.now,
        startedAt: action.now,
        perks: action.perks ?? (state.phase === 'starting' ? state.perks : NO_PERKS),
      }

    case 'guess': {
      if (state.phase !== 'playing' || state.locked || !state.challenge) return state
      if (state.challenge.scale === true && state.scaleRun !== null) {
        // Anneau déjà vide (son minuteur n'a pas encore sonné) : la note est manquée.
        const scaleDeadline = scaleNoteDeadlineAt(state)
        return scaleDeadline !== null && action.now >= scaleDeadline
          ? guessScaleNote(state, state.scaleRun, null, scaleDeadline)
          : guessScaleNote(state, state.scaleRun, action.pc, action.now)
      }
      // Réponse arrivée après l'échéance : refusée, comme si le minuteur avait sonné à temps.
      if (isExpired(state, action.now)) {
        return timeUp(state, deadlineAt(state)!)
      }
      // Délai de la note (anneau) déjà écoulé : elle est manquée.
      const noteDeadline = noteDeadlineAt(state)
      if (noteDeadline !== null && action.now >= noteDeadline) {
        return missNote(state, noteDeadline)
      }
      // Aura Crusher : note double. Une première touche juste attend la seconde ;
      // seules les deux jouées ensemble (dans la fenêtre) valent la note. Seule,
      // ou trop tard, elle ne coûte rien : il faut rejouer les deux ensemble.
      const pair = state.challenge.pair
      const pairTouch =
        pair !== undefined && (action.pc === state.challenge.pc || action.pc === pair.pc)
      if (pairTouch && !pairCompletes(state.pairHalf, action.pc, action.now)) {
        return { ...state, pairHalf: { pc: action.pc, at: action.now } }
      }
      const correct = action.pc === state.challenge.pc || pairTouch
      const streak = correct ? state.streak + 1 : 0
      const reactionMs = Math.max(0, action.now - (state.challengeShownAt ?? action.now))
      // Note du coup de pouce : ni multipliée, ni comptée pour le combo, et
      // seule la dernière bonne réponse attendue fait avancer la progression.
      const assisted = state.challenge.assist === true && state.assist !== null
      const completesAssist = assisted && correct && state.assist!.remaining <= 1
      // Note de la triade : comptée normalement et pour le combo, hors coup de pouce,
      // et doublée si elle est trouvée avant la fin de son anneau. Combo et anneau
      // valent chacun ×2 : ils ne s'additionnent pas.
      const triadNote = state.challenge.triad === true && state.triad !== null
      const correctCount = state.correctCount + (correct && (!assisted || completesAssist) ? 1 : 0)
      const step: ComboStep = assisted
        ? { combo: null, fastStreak: 0, multiplier: 1, triggered: false }
        : stepCombo(
            state.combo,
            state.fastStreak,
            { now: action.now, correct, reactionMs },
            state.perks.comboBonusMs,
          )
      // Gardien : le combo s'enflamme après une longue série de bonnes réponses,
      // comme celui du boss ; la note qui l'atteint n'en profite pas encore.
      const fire =
        state.level.guardian === true &&
        step.multiplier > 1 &&
        state.comboStreak >= GUARDIAN_RULES.fire.streak
      const comboMultiplier = fire ? GUARDIAN_RULES.fire.multiplier : step.multiplier
      const boosted =
        triadNote && correct
          ? Math.max(comboMultiplier, triadMultiplier(reactionMs))
          : comboMultiplier
      // Note de la partition trouvée : elle vaut double, sans s'ajouter au combo
      // ni à l'anneau d'une triade (hors coup de pouce, jamais multiplié).
      const partitionNote =
        correct &&
        !assisted &&
        state.perks.partition.some(
          (p) => p.stringIndex === state.challenge!.stringIndex && p.fret === state.challenge!.fret,
        )
      const multiplier = partitionNote
        ? Math.max(boosted, ITEM_RULES.partition.multiplier)
        : boosted
      const base = correct ? basePoints(reactionMs) : 0
      // Note au cœur trouvée : une vie revient, si l'une manque (jamais au-delà du maximum).
      const healed =
        correct &&
        state.challenge.heart === true &&
        livesLeft(state) !== null &&
        state.forgivenMistakes < state.mistakes
      const looted = correct ? state.challenge.loot : undefined
      // Héros : son facteur s'applique par-dessus tout le reste.
      // Lampes tombées en butin : leur facteur s'y ajoute.
      const factor = correct
        ? heroFactor(state.perks, state.challenge, reactionMs, { assisted }) *
          state.perks.scoreFactor
        : 1
      const result: GuessResult = {
        id: state.challenge.id,
        challenge: state.challenge,
        guess: action.pc,
        correct,
        streak,
        at: action.now,
        reactionMs,
        basePoints: base,
        multiplier,
        points: Math.round(base * multiplier * factor),
        comboTriggered: step.triggered,
        assisted,
        ...(factor !== 1 ? { heroFactor: factor } : {}),
        ...(triadNote ? { bonus: 'triad' as const } : {}),
        ...(partitionNote && boosted < ITEM_RULES.partition.multiplier
          ? { partition: true as const }
          : {}),
        ...(fire && correct ? { fire: true as const } : {}),
        ...(healed ? { heart: true as const } : {}),
        // Butin : trouvée, la note applique son consommable ; manquée, il est perdu.
        ...(looted ? { loot: looted } : {}),
      }
      const results = [...state.results, result]
      const won = correctCount >= state.level.targetCount

      const echo = echoStep(state, correct, step)
      let { combo } = step
      let { fastStreak } = echo
      let assist = state.assist
      let assistUsed = state.assistUsed
      let bonusTimeMs = state.bonusTimeMs
      let { triad, lastTriad } = triadNote
        ? advanceTriad(
            state.triad!,
            { id: state.challenge.id, correct, reactionMs },
            state.lastTriad,
          )
        : { triad: state.triad, lastTriad: state.lastTriad }
      // Triade réussie : la forme de gamme qui la prolonge s'ouvre, le temps (et la
      // jauge du combo) se suspend.
      let scaleRun = state.scaleRun
      let pausedAt = state.pausedAt
      const plan = triadNote ? state.triad!.scale : null
      if (!won && plan && triad === null && lastTriad?.success) {
        scaleRun = { ...plan.shape, accents: plan.accents, step: 0, outcomes: [], points: 0 }
        pausedAt = action.now
        lastTriad = { ...lastTriad, scale: plan.shape.kind }
      }
      if (assisted && assist) {
        // Une erreur ne consomme rien : la note revient jusqu'à être trouvée.
        if (completesAssist) assist = null
        else if (correct) assist = { ...assist, remaining: assist.remaining - 1 }
      } else if (
        !won &&
        !assistUsed &&
        !triadNote &&
        triad === null &&
        scaleRun === null &&
        // Sans compte à rebours, rien à rallonger : pas de coup de pouce.
        !isUntimed(state.level) &&
        shouldOfferAssist(results, action.roll ?? 1)
      ) {
        // Coup de pouce offert : du temps en plus, et la note qui vient d'être
        // révélée revient plusieurs fois.
        assist = {
          pc: state.challenge.pc,
          total: ASSIST_RULES.repeats,
          remaining: ASSIST_RULES.repeats,
        }
        assistUsed = true
        bonusTimeMs += ASSIST_RULES.bonusTimeMs
        combo = null
        fastStreak = 0
      }
      // Le coup de pouce l'emporte sur une grappe en cours : elle s'efface.
      const queue = assist !== null ? [] : state.queue

      return loseOnLives(
        {
          ...state,
          phase: won ? 'won' : 'playing',
          endedAt: won ? action.now : null,
          locked: true,
          correctCount,
          mistakes: state.mistakes + (correct ? 0 : 1),
          forgivenMistakes: state.forgivenMistakes + (healed ? 1 : 0),
          streak,
          bestStreak: Math.max(state.bestStreak, streak),
          comboStreak: echo.comboStreak,
          echoHeld: echo.echoHeld,
          score: state.score + result.points,
          // La partie gagnée, combo et coup de pouce s'éteignent avec elle.
          combo: won ? null : combo,
          fastStreak,
          assist: won ? null : assist,
          assistUsed,
          bonusTimeMs,
          queue: won ? [] : queue,
          triad: won ? null : triad,
          lastTriad,
          // Une triade qui s'achève impose quelques notes ordinaires avant la suivante.
          triadCooldown:
            triadNote && triad === null
              ? TRIAD_RULES.minNotesBetween
              : triadNote
                ? state.triadCooldown
                : Math.max(0, state.triadCooldown - 1),
          scaleRun,
          pausedAt,
          lastResult: result,
          results,
          // Butin remporté : le consommable agit dès maintenant.
          ...(looted
            ? {
                perks: applyLoot(state.perks, looted),
              }
            : {}),
        },
        action.now,
      )
    }

    case 'announceTriad': {
      if (
        state.phase !== 'playing' ||
        !state.locked ||
        state.triadIntro ||
        state.revival ||
        !canStartTriad(state)
      ) {
        return state
      }
      // Pause d'annonce : le temps se fige, et la jauge du combo avec lui. Un combo
      // tout juste échu (son minuteur n'a pas encore sonné) s'éteint maintenant.
      const live = isComboLive(state.combo, action.now)
      return {
        ...state,
        triadIntro: { ...action.triad, at: action.now, id: action.now },
        pausedAt: action.now,
        combo: live ? state.combo : null,
        fastStreak: live || state.combo === null ? state.fastStreak : 0,
      }
    }

    case 'next': {
      if (state.phase !== 'playing' || !state.locked) return state
      // Fin d'une annonce (triade, médiator neuf, supplément de gamme) : le temps
      // reprend, la pause est décomptée, et la jauge du combo repart où elle s'était figée.
      const announced =
        state.triadIntro !== null || state.revival !== null || state.scaleReward !== null
      const pausedFor = announced ? action.now - (state.pausedAt ?? action.now) : 0
      const shown: GameState = {
        ...state,
        challenge: action.challenge,
        challengeShownAt: action.now,
        locked: false,
        queue: action.queue ?? state.queue,
        pairHalf: null,
        ...(announced
          ? {
              triadIntro: null,
              revival: null,
              scaleReward: null,
              pausedAt: null,
              pausedMs: state.pausedMs + pausedFor,
              combo: resumeCombo(state.combo, pausedFor),
            }
          : {}),
      }
      if (!action.triad) return shown
      if (!canStartTriad(state)) {
        // Triade refusée : la note reste, mais redevient une note ordinaire.
        const { triad: _ignored, ...plain } = action.challenge
        return { ...shown, challenge: plain }
      }
      // Triade engagée : le combo continue de tourner.
      return {
        ...shown,
        triad: {
          ...action.triad,
          step: 0,
          clean: true,
          missed: 0,
          slowestMs: 0,
          slot: state.correctCount,
        },
        triadsStarted: state.triadsStarted + 1,
        triadSlots: [...state.triadSlots, state.correctCount],
      }
    }

    case 'timeUp':
      if (state.phase !== 'playing') return state
      return timeUp(state, action.now)

    case 'noteTimeUp': {
      const noteDeadline = noteDeadlineAt(state)
      if (noteDeadline === null || action.now < noteDeadline) return state
      return missNote(state, noteDeadline)
    }

    case 'scaleNoteTimeUp': {
      // Anneau vide : la note du parcours est manquée, le parcours s'arrête là.
      const scaleDeadline = scaleNoteDeadlineAt(state)
      if (scaleDeadline === null || action.now < scaleDeadline || !state.scaleRun) return state
      return guessScaleNote(state, state.scaleRun, null, scaleDeadline)
    }

    case 'comboExpire':
      // Jauge vide : le combo s'éteint, il faudra à nouveau trois réponses rapides.
      // En pause, la jauge est figée : rien ne s'épuise.
      if (!state.combo || state.pausedAt !== null || action.now < state.combo.endsAt) return state
      return { ...state, combo: null, fastStreak: 0 }

    case 'revealStrings':
      // Cordes neuves armées : au premier danger, et une seule fois, les notes se nomment.
      if (state.perks.revealMs <= 0 || state.revealFromMs !== null) return state
      if (!inDanger(state, action.now)) return state
      return { ...state, revealFromMs: activeMs(state, action.now) }
  }
}

/**
 * Reprise d'une partie suspendue, `now - suspendedAt` plus tard : le décompte
 * repart de son début ; en jeu, tout ce qui se mesure dans le temps (échéance
 * de la partie, jauge du combo, temps de réaction et anneau de la note, annonce
 * de triade) est décalé d'autant. Pendant une pause du jeu (annonce, parcours
 * de gamme), sa durée compte déjà la suspension : rien d'autre à décaler.
 */
function resume(state: GameState, now: number): GameState {
  const suspendedFor = Math.max(0, now - state.suspendedAt!)
  if (state.phase === 'starting') return { ...state, suspendedAt: null, startingAt: now }
  const shift = (at: number | null) => (at === null ? null : at + suspendedFor)
  const running = state.pausedAt === null
  return {
    ...state,
    suspendedAt: null,
    challengeShownAt: shift(state.challengeShownAt),
    triadIntro: state.triadIntro && { ...state.triadIntro, at: state.triadIntro.at + suspendedFor },
    revival: state.revival && { ...state.revival, at: state.revival.at + suspendedFor },
    scaleReward: state.scaleReward && {
      ...state.scaleReward,
      at: state.scaleReward.at + suspendedFor,
    },
    pausedMs: running ? state.pausedMs + suspendedFor : state.pausedMs,
    combo: running ? resumeCombo(state.combo, suspendedFor) : state.combo,
  }
}

/**
 * Note ordinaire manquée : son délai (anneau) s'est écoulé sans
 * réponse. Elle compte comme une erreur, sans faire avancer la partie ; le
 * combo continue (le temps seul l'épuise), mais la série repart de zéro.
 */
function missNote(state: GameState, now: number): GameState {
  const challenge = state.challenge!
  const step = stepCombo(
    state.combo,
    state.fastStreak,
    { now, correct: false, reactionMs: 0 },
    state.perks.comboBonusMs,
  )
  const result: GuessResult = {
    id: challenge.id,
    challenge,
    guess: null,
    correct: false,
    streak: 0,
    at: now,
    reactionMs: null,
    basePoints: 0,
    multiplier: 1,
    points: 0,
    comboTriggered: false,
    assisted: false,
  }
  const echo = echoStep(state, false, step)
  return loseOnLives(
    {
      ...state,
      locked: true,
      mistakes: state.mistakes + 1,
      streak: 0,
      combo: step.combo,
      ...echo,
      triadCooldown: Math.max(0, state.triadCooldown - 1),
      lastResult: result,
      results: [...state.results, result],
    },
    now,
  )
}

/**
 * Élan du combo après une réponse : la série qui enflamme le combo d'un
 * gardien (`comboStreak`) et celle des réponses rapides qui l'allume
 * (`fastStreak`). Une erreur les remet à zéro ; avec la pédale d'écho, une
 * erreur isolée est pardonnée (`echoHeld`), la suivante non.
 */
function echoStep(
  state: GameState,
  correct: boolean,
  step: ComboStep,
): Pick<GameState, 'comboStreak' | 'echoHeld' | 'fastStreak'> {
  if (correct) {
    return { comboStreak: state.comboStreak + 1, echoHeld: false, fastStreak: step.fastStreak }
  }
  if (state.perks.echo && !state.echoHeld) {
    return {
      comboStreak: state.comboStreak,
      echoHeld: true,
      // Combo en cours : l'erreur ne l'atteint pas ; sinon, le compte des réponses rapides tient.
      fastStreak: step.combo ? step.fastStreak : state.fastStreak,
    }
  }
  return { comboStreak: 0, echoHeld: false, fastStreak: step.fastStreak }
}

/**
 * Niveau à vies : la dernière erreur permise met fin à la partie, perdue, sur
 * la révélation de la note fautive.
 */
function loseOnLives(state: GameState, now: number): GameState {
  if (state.phase !== 'playing' || livesLeft(state) !== 0) return state
  return fail(state, now, {
    ...state,
    phase: 'lost',
    endedAt: now,
    combo: null,
    assist: null,
    triad: null,
    scaleRun: null,
    triadIntro: null,
    pausedAt: null,
  })
}

/**
 * Défaite (temps écoulé, dernière vie perdue) : `ended` est la partie perdue.
 * Avec un médiator neuf pas encore servi, le joueur se relève au contraire là
 * où il était tombé : notes trouvées, score et erreurs (pour les étoiles)
 * restent ; il lui reste au moins `ITEM_RULES.pick.timeShare` du temps initial
 * du niveau (sauf partie sans compte à rebours), et ses vies lui sont rendues. Combo, coup de pouce, triade et
 * parcours s'éteignent ; le temps se fige le temps de l'annonce (`revival`),
 * que clôt la note suivante (`next`).
 */
function fail(state: GameState, now: number, ended: GameState): GameState {
  if (!state.perks.revive || state.revived) return ended
  const remainingMs = Math.max(0, totalDurationMs(state) - activeMs(state, now))
  // Sans compte à rebours, le médiator ne rend que les vies.
  const bonusMs = isUntimed(state.level)
    ? 0
    : Math.max(0, Math.round(state.level.durationMs * ITEM_RULES.pick.timeShare) - remainingMs)
  const lives = livesLeft(state) === null ? 0 : state.mistakes - state.forgivenMistakes
  return {
    ...ended,
    phase: 'playing',
    endedAt: null,
    locked: true,
    bonusTimeMs: state.bonusTimeMs + bonusMs,
    // La pause d'un parcours interrompu est close à cet instant ; celle de l'annonce commence.
    pausedMs: state.pausedMs + (state.pausedAt === null ? 0 : now - state.pausedAt),
    pausedAt: now,
    fastStreak: 0,
    revived: true,
    forgivenMistakes: state.mistakes,
    queue: [],
    revival: { id: now, at: now, bonusMs, lives },
  }
}

/**
 * Fin du temps imparti. Une note encore en attente de réponse est révélée
 * (tentative `guess: null`, non comptée comme erreur) ; si une révélation est
 * déjà en cours (`locked`), elle suffit.
 */
function timeUp(state: GameState, now: number): GameState {
  const ended: GameState = {
    ...state,
    phase: 'lost',
    locked: true,
    endedAt: now,
    combo: null,
    assist: null,
    triad: null,
    scaleRun: null,
    triadIntro: null,
    pausedAt: null,
  }
  if (state.locked || !state.challenge) return fail(state, now, ended)
  const result: GuessResult = {
    id: state.challenge.id,
    challenge: state.challenge,
    guess: null,
    correct: false,
    streak: 0,
    at: now,
    reactionMs: null,
    basePoints: 0,
    multiplier: 1,
    points: 0,
    comboTriggered: false,
    assisted: state.challenge.assist === true,
    ...(state.challenge.triad ? { bonus: 'triad' as const } : {}),
  }
  return fail(state, now, {
    ...ended,
    streak: 0,
    lastResult: result,
    results: [...state.results, result],
  })
}

/**
 * Fait avancer la triade d'une réponse. Elle va toujours au bout de ses trois
 * notes ; la dernière réponse en livre l'issue : réussie si toutes trois ont été
 * justes et rapides.
 */
function advanceTriad(
  triad: TriadState,
  answer: { id: number; correct: boolean; reactionMs: number },
  lastTriad: TriadOutcome | null = null,
): { triad: TriadState | null; lastTriad: TriadOutcome | null } {
  const missed = triad.missed + (answer.correct ? 0 : 1)
  const slowestMs = Math.max(triad.slowestMs, answer.reactionMs)
  const clean = missed === 0 && slowestMs < TRIAD_RULES.fastReactionMs
  if (triad.step + 1 < triad.notes.length) {
    return { triad: { ...triad, step: triad.step + 1, clean, missed, slowestMs }, lastTriad }
  }
  return {
    triad: null,
    lastTriad: {
      id: answer.id,
      root: triad.root,
      quality: triad.quality,
      slot: triad.slot,
      success: clean,
      ...(clean ? {} : { reason: missed > 0 ? ('wrong' as const) : ('slow' as const) }),
      missed,
      slowestMs,
    },
  }
}

/**
 * Réponse à une note du parcours de gamme : juste, elle se paie au barème de son
 * temps de réaction, comme toute réponse, mais sans multiplicateur. Fausse, ou
 * laissée filer (anneau vide, `pc` nul), elle ne rapporte rien et interrompt le
 * parcours : la bonne note est révélée, puis le temps reprend. Ni progression,
 * ni série, ni erreur comptée pour la partie, ni combo : sa jauge reste figée.
 * Au bout d'un parcours sans faute, le supplément s'ajoute et s'annonce
 * (`scaleReward`) : le temps reste figé jusqu'à la note suivante.
 */
function guessScaleNote(
  state: GameState,
  run: ScaleRunState,
  pc: GuessResult['guess'],
  now: number,
): GameState {
  const challenge = state.challenge!
  const correct = pc !== null && pc === challenge.pc
  // Anneau vide : pas de réponse, comme un temps écoulé (la bonne note est révélée).
  const reactionMs = pc === null ? null : Math.max(0, now - (state.challengeShownAt ?? now))
  // Héros (Nail Butcher, Eater of Sanity) : les points du parcours suivent son facteur.
  const factor =
    correct && reactionMs !== null
      ? heroFactor(state.perks, challenge, reactionMs, { assisted: false }) *
        state.perks.scoreFactor
      : 1
  const base = correct && reactionMs !== null ? basePoints(reactionMs) : 0
  const points = Math.round(base * factor)
  const result: GuessResult = {
    id: challenge.id,
    challenge,
    guess: pc,
    correct,
    streak: state.streak,
    at: now,
    reactionMs,
    basePoints: base,
    multiplier: 1,
    points,
    comboTriggered: false,
    assisted: false,
    bonus: 'scale',
    ...(factor !== 1 ? { heroFactor: factor } : {}),
  }
  const outcomes = [...run.outcomes, correct ? ('hit' as const) : ('miss' as const)]
  const common = { locked: true, lastResult: result, results: [...state.results, result] }

  if (correct && run.step + 1 < run.notes.length) {
    return {
      ...state,
      ...common,
      score: state.score + points,
      scaleRun: { ...run, step: run.step + 1, outcomes, points: run.points + points },
    }
  }
  // Dernière note jouée juste, ou première faute : le parcours s'achève.
  const hits = outcomes.filter((o) => o === 'hit').length
  const perfect = correct
  const bonus = perfect ? Math.round(SCALE_RULES.perfectBonus * scaleBonusFactor(state)) : 0
  const outcome = {
    id: challenge.id,
    root: run.root,
    quality: run.quality,
    kind: run.kind,
    hits,
    total: run.notes.length,
    points: run.points + points + bonus,
    perfect,
    bonus,
  }
  const ended = {
    ...state,
    ...common,
    score: state.score + points + bonus,
    scaleRun: null,
    lastScaleRun: outcome,
  }
  // Sans faute : le supplément s'annonce, partie toujours en pause.
  if (perfect) return { ...ended, scaleReward: { id: challenge.id, at: now, bonus } }
  const pausedFor = Math.max(0, now - (state.pausedAt ?? now))
  return {
    ...ended,
    // Fin de la pause : le temps, et la jauge du combo, reprennent où ils s'étaient arrêtés.
    pausedMs: state.pausedMs + pausedFor,
    pausedAt: null,
    combo: resumeCombo(state.combo, pausedFor),
  }
}

/** Supplément d'un parcours sans faute : Nail Butcher et Eater of Sanity le font monter. */
function scaleBonusFactor(state: GameState): number {
  const { scoreFactor } = state.perks
  if (state.perks.hero === 'nail-butcher') return HERO_RULES.nailButcher.scoreFactor * scoreFactor
  if (state.perks.hero === 'eater-of-sanity')
    return HERO_RULES.eaterOfSanity.scoreFactor * scoreFactor
  return scoreFactor
}
