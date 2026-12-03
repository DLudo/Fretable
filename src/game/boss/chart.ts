import { BOSS_RULES } from '@/game/config'
import { createChallenge, createChallengeAmong, pick, type Random } from '@/game/engine/challenge'
import type { Challenge, FretPosition } from '@/game/engine/types'
import type { LevelConfig } from '@/game/levels/levels'
import { isSharp } from '@/game/music/notes'
import { pitchClassAt, type Tuning } from '@/game/music/tuning'
import { windowOf, type WindowRules } from './reducer'
import type { BossNote } from './types'

export type ChartRules = Pick<typeof BOSS_RULES, 'bossLife' | 'life' | 'startDelayMs' | 'fadeMs'> &
  WindowRules & {
    /** Trajet d'un fantôme et écart entre deux notes (voir `BOSS_RULES`). */
    travelMs: number
    intervalMs: number
    /** Notes bonus : chance par intervalle, trajet, fenêtre (voir `BOSS_RULES.bonus`). */
    bonus: { chance: number; travelMs: number; earlyMs: number; lateMs: number }
    /** Notes tenues : chance par note du boss, durée du maintien, battement de la touche (voir `BOSS_RULES.hold`). */
    hold: { chance: number; durationMs: number; keyGapMs: number }
  }

/**
 * Nombre de notes de la partition : de quoi finir le combat, quoi qu'il arrive.
 * Le boss tombe après `bossLife` réussites, et chaque échec ne fait qu'allonger
 * le combat ; mais le joueur n'encaisse qu'un nombre fini d'échecs : chacun lui
 * coûte au moins `min(miss, wrong)`, et sa vie de départ plus tout ce que les
 * réussites peuvent lui rendre n'en couvre pas davantage (62 notes du boss au
 * plus avec les réglages actuels, notes bonus non comprises). Sans coût
 * d'échec, le combat est borné au triple.
 */
export function bossChartLength(
  rules: Pick<ChartRules, 'bossLife' | 'life'> = BOSS_RULES,
  /** Vie rendue en cours de combat (médiator neuf), qui permet d'encaisser davantage. */
  extraLife = 0,
): number {
  const { miss, wrong, heal } = rules.life
  const start = rules.life.start + extraLife
  const cost = Math.min(miss, wrong)
  const maxHeal = Math.max(heal.perfect, heal.great, heal.good)
  const failures =
    cost > 0 ? Math.ceil((start + rules.bossLife * maxHeal) / cost) : rules.bossLife * 2
  return rules.bossLife + failures
}

/**
 * Partition du boss : `bossChartLength` positions tirées au hasard dans le
 * périmètre du niveau (jamais deux fois la même note d'affilée), parties à
 * intervalle régulier : la première `startDelayMs` après `startAt`, puis une
 * toutes les `intervalMs`, chacune `travelMs` avant d'atteindre sa cible. Entre
 * deux d'entre elles, une note bonus peut s'intercaler (`bonus.chance`) : elle
 * atteint sa cible à mi-chemin, après un trajet plus court (`bonus.travelMs`),
 * sur une case libre (voir `bonusPosition`). Les notes sont rangées dans leur
 * ordre d'arrivée. Le calendrier ne bouge plus ensuite, quels que soient les
 * jugements ; le combat s'arrête dès que le boss ou le joueur tombe, notes
 * encore en vol comprises.
 */
export function createBossChart(
  level: LevelConfig,
  tuning: Tuning,
  random: Random,
  startAt: number,
  rules: ChartRules = BOSS_RULES,
  options: BossChartOptions = {},
): BossNote[] {
  const count = bossChartLength(rules, options.extraLife)
  const positions = options.positions ?? []
  const inPartition = (note: Pick<BossNote, 'stringIndex' | 'fret'>) =>
    positions.some((p) => p.stringIndex === note.stringIndex && p.fret === note.fret)
  // Les notes du boss d'abord, chacune différente de la précédente ; avec la
  // partoche, tirées parmi ses cases.
  const regular: BossNote[] = []
  let previous: Challenge | null = null
  for (let i = 0; i < count; i++) {
    previous =
      positions.length > 0
        ? createChallengeAmong(i + 1, positions, tuning, random, previous)
        : createChallenge(i + 1, level, tuning, random, previous)
    const { stringIndex, fret, pc } = previous
    const launchAt = startAt + rules.startDelayMs + i * rules.intervalMs
    regular.push({ id: 0, stringIndex, fret, pc, launchAt, hitAt: launchAt + rules.travelMs })
  }
  // Certaines se tiennent, une à la fois : aucune ne commence avant que la
  // touche de la précédente ait été relâchée.
  // Deux notes tenues à l'écran en même temps ne partagent pas non plus de couloir.
  // Seules les notes naturelles se tiennent : au clavier, un dièse tenu garderait
  // Maj enfoncée, et toutes les notes jouées pendant ce temps deviendraient dièses.
  let freeAt = Number.NEGATIVE_INFINITY
  const holds: BossNote[] = []
  for (let i = 0; i < count; i++) {
    if (regular[i].hitAt <= freeAt || isSharp(regular[i].pc) || random() >= rules.hold.chance) {
      continue
    }
    const hold = { ...regular[i], holdMs: rules.hold.durationMs }
    const sharesLane = holds.some(
      (other) =>
        other.fret === hold.fret && overlaps(onScreen(other, rules), onScreen(hold, rules)),
    )
    if (sharesLane) continue
    regular[i] = hold
    holds.push(hold)
    freeAt = hold.hitAt + rules.hold.durationMs + rules.hold.keyGapMs
  }
  // Pendant un maintien, aucune autre note ne demande sa touche ni ne monte dans
  // son couloir : celles qui le feraient changent de case.
  for (let i = 0; i < count; i++) {
    const note = regular[i]
    if (note.holdMs || !clashes(note, holds, rules)) continue
    const neighbours = [regular[i - 1], regular[i + 1]].filter(Boolean)
    const position = freePosition(note, neighbours, holds, level, tuning, random, rules, positions)
    if (position) regular[i] = { ...note, ...position }
  }
  // Partoche : les notes restées sur ses cases valent double.
  if (positions.length > 0) {
    for (let i = 0; i < count; i++) {
      if (inPartition(regular[i])) regular[i] = { ...regular[i], partition: true }
    }
  }
  // Puis les notes bonus, à mi-chemin de la suivante (jamais après la dernière),
  // chacune placée parmi toutes les notes déjà posées.
  const notes = regular.slice()
  for (let i = 0; i < count - 1; i++) {
    if (random() >= rules.bonus.chance) continue
    const hitAt = regular[i].hitAt + rules.intervalMs / 2
    const timing = { launchAt: hitAt - rules.bonus.travelMs, hitAt, bonus: true as const }
    // Ni la touche de ses voisines, ni celle d'une note tenue pendant ce temps.
    const neighbours = [
      regular[i],
      regular[i + 1],
      ...holds.filter((h) => holdsKey(h, hitAt, rules)),
    ]
    const position = bonusPosition(timing, neighbours, notes, level, tuning, random, rules)
    if (position) notes.push({ id: 0, ...position, ...timing })
  }
  return notes.sort((a, b) => a.hitAt - b.hitAt).map((note, index) => ({ ...note, id: index + 1 }))
}

/** Variantes de la partition, selon les consommables du joueur. */
export interface BossChartOptions {
  /** Partoche de l'enfer : cases d'où sont tirées les notes du boss (les notes bonus restent libres). */
  positions?: readonly FretPosition[]
  /** Vie rendue en cours de combat (médiator neuf) : la partition s'allonge d'autant. */
  extraLife?: number
}

type Timing = Pick<BossNote, 'launchAt' | 'hitAt' | 'bonus' | 'holdMs'>

/**
 * Présence d'une note à l'écran : de son départ (anneau et couloir paraissent)
 * jusqu'à la fin de sa fenêtre, plus le fondu d'un fantôme manqué ; pour une
 * note tenue, jusqu'au terme de son maintien.
 */
function onScreen(note: Timing, rules: ChartRules): { from: number; until: number } {
  const closes = note.hitAt + windowOf(note, rules).lateMs + rules.fadeMs
  return { from: note.launchAt, until: Math.max(closes, note.hitAt + (note.holdMs ?? 0)) }
}

const overlaps = (a: { from: number; until: number }, b: { from: number; until: number }) =>
  a.from < b.until && b.from < a.until

/** La touche de la note tenue `hold` est occupée à l'instant `at` (maintien, puis battement). */
function holdsKey(hold: BossNote, at: number, rules: ChartRules): boolean {
  const from = hold.hitAt - windowOf(hold, rules).earlyMs
  return at >= from && at <= hold.hitAt + (hold.holdMs ?? 0) + rules.hold.keyGapMs
}

/** La note demande la touche d'une note tenue, ou monte dans son couloir pendant qu'elle est à l'écran. */
function clashes(note: BossNote, holds: readonly BossNote[], rules: ChartRules): boolean {
  return holds.some(
    (hold) =>
      hold !== note &&
      hold.hitAt !== note.hitAt &&
      ((hold.pc === note.pc && holdsKey(hold, note.hitAt, rules)) ||
        (hold.fret === note.fret && overlaps(onScreen(hold, rules), onScreen(note, rules)))),
  )
}

/**
 * Nouvelle case d'une note qui gênerait un maintien : hors des couloirs des
 * notes tenues à l'écran en même temps qu'elle, sur une touche ni tenue à son
 * instant, ni celle de ses voisines. `null` si aucune ne convient (la note
 * garde alors la sienne).
 */
function freePosition(
  note: BossNote,
  neighbours: readonly BossNote[],
  holds: readonly BossNote[],
  level: LevelConfig,
  tuning: Tuning,
  random: Random,
  rules: ChartRules,
  /** Partoche : cases à préférer, s'il en reste une libre. */
  preferred: readonly FretPosition[] = [],
): Pick<BossNote, 'stringIndex' | 'fret' | 'pc'> | null {
  const span = onScreen(note, rules)
  const blockedFrets = new Set(
    holds.filter((hold) => overlaps(onScreen(hold, rules), span)).map((hold) => hold.fret),
  )
  const blockedPcs = new Set([
    ...neighbours.map((n) => n.pc),
    ...holds.filter((hold) => holdsKey(hold, note.hitAt, rules)).map((hold) => hold.pc),
  ])
  const candidates: Pick<BossNote, 'stringIndex' | 'fret' | 'pc'>[] = []
  for (const stringIndex of level.strings) {
    for (let fret = level.frets.min; fret <= level.frets.max; fret++) {
      const pc = pitchClassAt(tuning, stringIndex, fret)
      if (!blockedFrets.has(fret) && !blockedPcs.has(pc)) candidates.push({ stringIndex, fret, pc })
    }
  }
  const favoured = candidates.filter((c) =>
    preferred.some((p) => p.stringIndex === c.stringIndex && p.fret === c.fret),
  )
  if (favoured.length > 0) return pick(favoured, random)
  return candidates.length > 0 ? pick(candidates, random) : null
}

/**
 * Position d'une note bonus : sur une case qu'aucune autre note n'occupe tant
 * qu'elle est à l'écran, sur quelque corde que ce soit. Couloirs et fantômes
 * montant à la verticale de leur case, le sien n'appartient qu'à elle : jamais
 * de file de notes dans sa colonne, dont l'ordre serait difficile à lire. Sa
 * touche diffère aussi de celles de ses deux voisines (`neighbours`). `null` si
 * aucune position ne convient : le bonus saute son tour (jamais avec le niveau
 * actuel, dont les douze cases en laissent toujours de libres).
 */
function bonusPosition(
  timing: Timing,
  neighbours: readonly BossNote[],
  notes: readonly BossNote[],
  level: LevelConfig,
  tuning: Tuning,
  random: Random,
  rules: ChartRules,
): Pick<BossNote, 'stringIndex' | 'fret' | 'pc'> | null {
  const span = onScreen(timing, rules)
  const alongside = notes.filter((note) => {
    const other = onScreen(note, rules)
    return other.from < span.until && span.from < other.until
  })
  const frets = new Set(alongside.map((note) => note.fret))
  const candidates: Pick<BossNote, 'stringIndex' | 'fret' | 'pc'>[] = []
  for (const stringIndex of level.strings) {
    for (let fret = level.frets.min; fret <= level.frets.max; fret++) {
      const pc = pitchClassAt(tuning, stringIndex, fret)
      if (frets.has(fret)) continue
      if (neighbours.some((note) => note.pc === pc)) continue
      candidates.push({ stringIndex, fret, pc })
    }
  }
  return candidates.length > 0 ? pick(candidates, random) : null
}
