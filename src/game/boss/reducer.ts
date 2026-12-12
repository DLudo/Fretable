import { BOSS_RULES } from '@/game/config'
import type { PitchClass } from '@/game/music/notes'
import { bossMultiplier } from './combo'
import { bossInDanger } from './danger'
import { applyBossLoot, reshapesChart } from './loot'
import { ITEM_RULES } from '@/game/config'
import {
  NO_BOSS_PERKS,
  type BossAction,
  type BossJudged,
  type BossJudgement,
  type BossNote,
  type BossState,
} from './types'

/** Type élargi : nombres, chaînes et booléens perdent leur valeur littérale. */
type Widen<T> = T extends number
  ? number
  : T extends string
    ? string
    : T extends boolean
      ? boolean
      : T extends object
        ? { readonly [K in keyof T]: Widen<T[K]> }
        : T

/**
 * Réglages du boss (`BOSS_RULES`), élargis : un challenge en change certaines
 * valeurs, comme la vie du boss (voir `@/game/challenges`).
 */
export type BossRules = Widen<typeof BOSS_RULES>

/** Réglages des fenêtres de jugement : notes du boss, et notes bonus. */
export type WindowRules = {
  windows: { earlyMs: number; lateMs: number }
  bonus: { earlyMs: number; lateMs: number }
}

export function createBossState(rules: BossRules = BOSS_RULES): BossState {
  return {
    phase: 'ready',
    notes: [],
    hits: [],
    cursor: 0,
    life: rules.life.start,
    bossLife: rules.bossLife,
    score: 0,
    combo: 0,
    bestCombo: 0,
    startedAt: null,
    endedAt: null,
    lastHit: null,
    lastIgnored: null,
    suspendedAt: null,
    holding: null,
    holds: [],
    perks: NO_BOSS_PERKS,
    echoHeld: false,
    revived: false,
    revival: null,
    revealUntil: null,
    reshapeDue: false,
  }
}

/** Terme du maintien en cours : `hitAt` de la note tenue, plus sa durée ; `null` sans maintien. */
export function holdEndsAt(state: Pick<BossState, 'holding' | 'notes'>): number | null {
  if (!state.holding) return null
  const note = state.notes[state.holding.index]
  return note.hitAt + (note.holdMs ?? 0)
}

/**
 * Prochain instant où le temps seul décide de quelque chose : la fin de la
 * fenêtre de la note à jouer (raté), ou le terme du maintien en cours (tenu).
 */
export function nextBossEventAt(state: BossState, rules: BossRules = BOSS_RULES): number | null {
  if (state.phase !== 'playing' || state.suspendedAt !== null) return null
  const times = [nextMissAt(state, rules), holdEndsAt(state)].filter(
    (at): at is number => at !== null,
  )
  return times.length ? Math.min(...times) : null
}

/** Précision d'une bonne frappe, selon son écart à l'instant parfait. */
export function gradeHit(deltaMs: number, rules: BossRules = BOSS_RULES): BossJudgement {
  const gap = Math.abs(deltaMs)
  if (gap <= rules.windows.perfectMs) return 'perfect'
  if (gap <= rules.windows.greatMs) return 'great'
  return 'good'
}

/**
 * Fenêtre de jugement d'une note (ms avant et après l'instant parfait) : plus
 * large pour une note bonus, plus rapide que les autres (`BOSS_RULES.bonus`).
 */
export function windowOf(
  note: Pick<BossNote, 'bonus' | 'onBeat'>,
  rules: WindowRules = BOSS_RULES,
): { earlyMs: number; lateMs: number } {
  return note.bonus && !note.onBeat
    ? { earlyMs: rules.bonus.earlyMs, lateMs: rules.bonus.lateMs }
    : { earlyMs: rules.windows.earlyMs, lateMs: rules.windows.lateMs }
}

/** Fin de la fenêtre de la prochaine note à juger : passé cet instant, elle est manquée. */
export function nextMissAt(state: BossState, rules: BossRules = BOSS_RULES): number | null {
  if (state.phase !== 'playing' || state.suspendedAt !== null) return null
  const note = state.notes[state.cursor]
  return note ? note.hitAt + windowOf(note, rules).lateMs : null
}

/**
 * Moteur du boss : réducteur pur, piloté par l'horloge (`tick`) et les frappes
 * (`press`), à instants injectés. Une note se juge une seule fois : la première
 * frappe dans sa fenêtre décide (une mauvaise touche est une erreur, sauf la
 * première sur une note bonus, qui se retente une fois), une frappe avant la
 * fenêtre ne compte pas, et une fenêtre close sans frappe vaut un raté. Une
 * frappe sans effet est notée (`lastIgnored`) pour en montrer la raison. Les
 * notes se jouent dans l'ordre d'arrivée : une frappe vise toujours la première
 * note pas encore jugée, même si les suivantes sont déjà en vol. Seules les
 * réussites blessent le boss : il tombe à la `bossLife`-ième, et les échecs
 * ne font qu'allonger le combat, au prix de la vie du joueur. Les notes bonus
 * (`BossNote.bonus`) se jouent à leur tour, comme les autres, mais ne comptent
 * que pour le score. Le combo
 * (voir `bossComboTier`) multiplie les points des réussites qui suivent une
 * série, et retombe à la première erreur ou au premier raté. Suspendu
 * (`suspend`), le combat ne juge plus rien jusqu'à `resume`. Une note du boss
 * frappée à temps applique le butin qu'elle portait (`applyBossLoot`) ; bière
 * et partoche demandent alors une partition retaillée (`reshape`).
 */
export function bossReducer(
  state: BossState,
  action: BossAction,
  rules: BossRules = BOSS_RULES,
): BossState {
  // Combat suspendu : seuls la reprise et un nouveau départ ont un effet.
  if (state.suspendedAt !== null && action.type !== 'resume' && action.type !== 'start') {
    return state
  }
  switch (action.type) {
    case 'suspend': {
      if (state.phase !== 'playing') return state
      // Les fenêtres déjà closes se jugent d'abord : la suspension n'en rouvre aucune.
      // Un maintien en cours compte pour tenu : le joueur ne peut pas le garder.
      let swept = sweep(state, action.at, rules)
      if (swept.holding) swept = endHold(swept, 'held', action.at, rules)
      return swept.phase === 'playing' ? { ...swept, suspendedAt: action.at } : swept
    }

    case 'release': {
      const swept = sweep(state, action.at, rules)
      if (swept.phase !== 'playing' || swept.holding?.pc !== action.pc) return swept
      // Relâchée avant son terme (à la marge près), la note tenue est lâchée.
      const early = holdEndsAt(swept)! - action.at > rules.hold.releaseGraceMs
      return endHold(swept, early ? 'dropped' : 'held', action.at, rules)
    }

    case 'resume': {
      if (state.suspendedAt === null) return state
      // Les notes encore à juger partent d'autant plus tard : la partition
      // reprend là où elle s'était figée, en reculant au besoin pour que la note
      // à jouer laisse au joueur le temps de revenir (`resumeLeadMs`).
      const next = state.notes[state.cursor]
      const lead = next ? Math.max(0, rules.resumeLeadMs - (next.hitAt - state.suspendedAt)) : 0
      const shift = Math.max(0, action.at - state.suspendedAt) + lead
      const notes = state.notes.map((note, index) =>
        index < state.cursor
          ? note
          : { ...note, launchAt: note.launchAt + shift, hitAt: note.hitAt + shift },
      )
      return {
        ...state,
        notes,
        suspendedAt: null,
        revealUntil: state.revealUntil === null ? null : state.revealUntil + shift,
      }
    }

    case 'start': {
      const perks = action.perks ?? NO_BOSS_PERKS
      return {
        ...createBossState(rules),
        phase: 'playing',
        perks,
        notes: action.notes,
        hits: action.notes.map(() => null),
        holds: action.notes.map(() => null),
        startedAt: action.now,
      }
    }

    case 'tick':
      return sweep(state, action.at, rules)

    case 'reshape': {
      // Tirée d'une partition qui a changé depuis (reprise, autre retaille) : à refaire.
      if (state.phase !== 'playing' || state.notes !== action.base) return state
      // Les notes déjà jugées restent à leur place : seules les suivantes changent.
      const extend = <T>(list: readonly (T | null)[]) => action.notes.map((_, i) => list[i] ?? null)
      return {
        ...state,
        notes: action.notes,
        hits: extend(state.hits),
        holds: extend(state.holds),
        reshapeDue: false,
      }
    }

    case 'press': {
      // Les fenêtres closes d'abord : la frappe vise la note encore jouable.
      const swept = sweep(state, action.at, rules)
      if (swept.phase !== 'playing') return swept
      const note = swept.notes[swept.cursor]
      if (!note) return swept
      const deltaMs = action.at - note.hitAt
      // Avant la fenêtre, la frappe ne compte pas, et un retour en dit la raison.
      if (deltaMs < -windowOf(note, rules).earlyMs)
        return tooSoon(swept, action.at, action.pc, rules)
      // Note bonus : une première mauvaise touche ne la consomme pas, on peut
      // retenter une fois ; la deuxième la juge (sans rien coûter). Sur le
      // temps, elle se joue comme les autres : sans seconde chance.
      if (note.bonus && !note.onBeat && action.pc !== note.pc && !retried(swept)) {
        return ignore(swept, action.at, swept.cursor, 'wrong')
      }
      const judgement = action.pc === note.pc ? gradeHit(deltaMs, rules) : 'wrong'
      return resolve(swept, { judgement, at: action.at, deltaMs, guess: action.pc }, rules)
    }
  }
}

/** Frappe sans effet sur le jugement : seul son retour, sur la note `index`, est noté. */
function ignore(
  state: BossState,
  at: number,
  index: number,
  reason: NonNullable<BossState['lastIgnored']>['reason'],
): BossState {
  return { ...state, lastIgnored: { at, index, reason } }
}

/** La note à jouer a déjà essuyé une mauvaise touche (note bonus, qui se retente une fois). */
function retried(state: BossState): boolean {
  return state.lastIgnored?.reason === 'wrong' && state.lastIgnored.index === state.cursor
}

/**
 * Frappe avant la fenêtre de la note à jouer. La touche dit d'abord la note
 * visée : celle de la note à jouer, trop tôt ; celle de la note précédente, déjà
 * jugée, trop tard. Une autre touche vise la plus proche des deux fenêtres (la
 * fin de celle d'avant, ou le début de celle-ci). Visée, la note précédente
 * n'en dit rien si elle a été frappée, et « trop tard » si elle a filé (le raté
 * l'annonce, la frappe le précise). La partition évite de donner la même
 * touche à deux notes voisines (`createBossChart`).
 */
function tooSoon(state: BossState, at: number, pc: PitchClass, rules: BossRules): BossState {
  const previous = state.cursor - 1
  const before = state.notes[previous]
  const note = state.notes[state.cursor]
  if (before && pc !== note.pc) {
    const closedAt = before.hitAt + windowOf(before, rules).lateMs
    const opensAt = note.hitAt - windowOf(note, rules).earlyMs
    if (pc === before.pc || at - closedAt < opensAt - at) {
      return state.hits[previous]?.judgement === 'miss'
        ? ignore(state, at, previous, 'late')
        : state
    }
  }
  return ignore(state, at, state.cursor, 'early')
}

/**
 * Fin du maintien en cours : tenu, il rapporte ses points (multipliés par le
 * combo) et rend un peu de vie ; lâché, il coûte un raté et rompt le combo.
 */
function endHold(
  state: BossState,
  result: 'held' | 'dropped',
  at: number,
  rules: BossRules,
): BossState {
  const { index } = state.holding!
  const held = result === 'held'
  const points = held
    ? rules.hold.points * bossMultiplier(state.combo, rules) * state.perks.scoreFactor
    : 0
  const life = Math.min(
    rules.life.max,
    Math.max(0, state.life + (held ? rules.hold.heal : -rules.life.miss)),
  )
  const holds = state.holds.slice()
  holds[index] = { result, at, points }
  const echo = echoAfter(state, held)
  return revealOnDanger(
    knockOut(
      {
        ...state,
        holding: null,
        holds,
        life,
        score: state.score + points,
        ...echo,
      },
      at,
      rules,
    ),
    at,
    rules,
  )
}

/**
 * Combo après une note (ou un maintien) : une réussite l'entretient, un échec
 * le rompt. Avec la pédale d'écho, un échec isolé est pardonné (`echoHeld`) :
 * le combo tient, et seul un second échec d'affilée le rompt.
 */
function echoAfter(
  state: BossState,
  success: boolean,
  combo = state.combo,
): Pick<BossState, 'combo' | 'echoHeld'> {
  if (success) return { combo, echoHeld: false }
  if (state.perks.echo && !state.echoHeld) return { combo: state.combo, echoHeld: true }
  return { combo: 0, echoHeld: false }
}

/**
 * Vie à zéro : K.O. Avec un médiator neuf pas encore servi, le joueur se
 * relève au contraire avec `ITEM_RULES.pick.bossLifeShare` de sa vie maximale,
 * une fois par combat ; le combat continue, notes en vol comprises.
 */
function knockOut(state: BossState, at: number, rules: BossRules): BossState {
  if (state.phase !== 'playing' || state.life > 0) return state
  if (state.perks.revive && !state.revived && state.cursor < state.notes.length) {
    return {
      ...state,
      life: Math.round(rules.life.max * ITEM_RULES.pick.bossLifeShare),
      revived: true,
      revival: { id: at, at },
    }
  }
  return { ...state, phase: 'lost', endedAt: at, holding: null }
}

/**
 * Cordes neuves : armées, elles se déclenchent quand la vie du joueur devient
 * basse (`bossInDanger`, la règle du liseré rouge), une seule fois par combat ;
 * les notes se nomment alors jusqu'à `at + perks.revealMs`.
 */
function revealOnDanger(state: BossState, at: number, rules: BossRules): BossState {
  if (state.perks.revealMs <= 0 || state.revealUntil !== null) return state
  if (!bossInDanger(state, rules)) return state
  return { ...state, revealUntil: at + state.perks.revealMs }
}

/**
 * Le temps passe jusqu'à `at` : le maintien arrivé à son terme compte pour
 * tenu, puis chaque note dont la fenêtre s'est close est jugée « raté ».
 */
function sweep(state: BossState, at: number, rules: BossRules): BossState {
  let next = state
  const holdEnd = holdEndsAt(next)
  if (holdEnd !== null && at >= holdEnd) next = endHold(next, 'held', holdEnd, rules)
  while (next.phase === 'playing') {
    const note = next.notes[next.cursor]
    if (!note) break
    const closesAt = note.hitAt + windowOf(note, rules).lateMs
    if (at <= closesAt) break
    next = resolve(next, { judgement: 'miss', at: closesAt, deltaMs: null, guess: null }, rules)
  }
  return next
}

/** Applique le jugement de la note en cours : vie, score, combo, fin de partie. */
function resolve(state: BossState, judged: BossJudged, rules: BossRules): BossState {
  const index = state.cursor
  const { judgement } = judged
  const success = judgement === 'perfect' || judgement === 'great' || judgement === 'good'
  // Note bonus : des points (multipliés) si elle est frappée, et rien d'autre.
  // Ni vie, ni boss, ni combo : la manquer ou se tromper ne coûte rien.
  const bonus = state.notes[index]?.bonus === true
  const change = bonus
    ? 0
    : success
      ? rules.life.heal[judgement]
      : judgement === 'wrong'
        ? -rules.life.wrong
        : -rules.life.miss
  const life = Math.min(rules.life.max, Math.max(0, state.life + change))
  // La série d'avant cette note fixe son multiplicateur ; un échec rompt le combo
  // (sauf un échec isolé, avec la pédale d'écho). Une note de la partoche vaut
  // au moins double, sans s'ajouter au combo.
  const note = state.notes[index]
  const comboMultiplier = bossMultiplier(state.combo, rules)
  const multiplier = !success
    ? 1
    : bonus
      ? rules.bonus.multiplier
      : note?.partition
        ? Math.max(comboMultiplier, ITEM_RULES.partition.multiplier)
        : comboMultiplier
  // Lampes tombées en butin : les réussites suivantes rapportent d'autant plus.
  const points = success ? rules.points[judgement] * multiplier * state.perks.scoreFactor : 0
  // Butin : la note du boss frappée à temps applique son consommable, sur-le-champ.
  const looted = success && !bonus ? note?.loot : undefined
  const perks = looted ? applyBossLoot(state.perks, looted) : state.perks
  const hit = { ...judged, multiplier, points, ...(looted ? { loot: looted } : {}) }
  const echo = bonus
    ? { combo: state.combo, echoHeld: state.echoHeld }
    : echoAfter(state, success, state.combo + 1)
  const hits = state.hits.slice()
  hits[index] = hit
  const cursor = index + 1
  const bossLife = success && !bonus ? Math.max(0, state.bossLife - 1) : state.bossLife
  const won = life > 0 && bossLife <= 0
  // Partition épuisée sans que le boss tombe (garde-fou : la partition est
  // taillée pour que le combat se termine avant, voir `bossChartLength`).
  const exhausted = !won && life > 0 && cursor >= state.notes.length
  // Note tenue frappée à temps : son maintien commence. Le combat fini, plus rien ne se tient.
  const holding =
    exhausted || won
      ? null
      : success && !bonus && note?.holdMs
        ? { index, pc: note.pc }
        : state.holding
  // K.O. (ou résurrection par le médiator neuf, même tombé à l'instant en butin) :
  // voir `knockOut`. Vie basse (cordes neuves, même tombées à l'instant) : voir `revealOnDanger`.
  return revealOnDanger(
    knockOut(
      {
        ...state,
        phase: exhausted ? 'lost' : won ? 'won' : 'playing',
        endedAt: exhausted || won ? hit.at : null,
        holding,
        hits,
        cursor,
        life,
        bossLife,
        score: state.score + points,
        ...echo,
        bestCombo: Math.max(state.bestCombo, echo.combo),
        lastHit: { ...hit, index },
        perks,
        reshapeDue: state.reshapeDue || (looted !== undefined && reshapesChart(looted)),
      },
      hit.at,
      rules,
    ),
    hit.at,
    rules,
  )
}
