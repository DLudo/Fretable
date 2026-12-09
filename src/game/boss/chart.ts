import { BOSS_RULES, HERO_RULES } from '@/game/config'
import { pick, type Random } from '@/game/engine/challenge'
import type { FretPosition } from '@/game/engine/types'
import type { HeroId } from '@/game/heroes/catalog'
import { allowsPosition, type LevelConfig } from '@/game/levels/levels'
import { isSharp, NOTES, type PitchClass } from '@/game/music/notes'
import { pitchClassAt, type Tuning } from '@/game/music/tuning'
import { placeBossLoot, type BossLootDrop } from './loot'
import { windowOf, type WindowRules } from './reducer'
import type { BossNote } from './types'

export type ChartRules = Pick<typeof BOSS_RULES, 'bossLife' | 'life' | 'startDelayMs' | 'fadeMs'> &
  WindowRules & {
    /** Trajet d'un fantôme et écart entre deux notes (voir `BOSS_RULES`). */
    travelMs: number
    intervalMs: number
    /** Écart maximal (en cases) entre deux notes successives (voir `BOSS_RULES.reachFrets`). */
    reachFrets: number
    /** Deux notes successives jamais sur la même case (voir `BOSS_RULES.distinctFretFromTier`). */
    distinctFret?: boolean
    /**
     * Notes bonus : chance par intervalle, trajet, fenêtre (voir `BOSS_RULES.bonus`).
     * `onBeat` : elles remplacent une note du boss, sur le temps, au lieu de
     * s'intercaler (`BOSS_RULES.bonus.onBeatFromTier`).
     */
    bonus: { chance: number; travelMs: number; earlyMs: number; lateMs: number; onBeat?: boolean }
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
 * périmètre du niveau (jamais deux fois la même note d'affilée, ni à plus de
 * `reachFrets` cases de la précédente), parties à intervalle régulier : la première `startDelayMs` après `startAt`, puis une
 * toutes les `intervalMs`, chacune `travelMs` avant d'atteindre sa cible. Entre
 * deux d'entre elles, une note bonus peut s'intercaler (`bonus.chance`) : elle
 * atteint sa cible à mi-chemin, après un trajet plus court (`bonus.travelMs`),
 * sur une case libre (voir `bonusPosition`). Sur le temps (`bonus.onBeat`),
 * elle remplace au contraire une note du boss, à sa place dans la cadence ; la
 * partition s'allonge d'autant, pour garder `bossChartLength` notes du boss.
 * Les notes sont rangées dans leur
 * ordre d'arrivée. Le calendrier ne bouge plus ensuite, quels que soient les
 * jugements ; le combat s'arrête dès que le boss ou le joueur tombe, notes
 * encore en vol comprises. Le butin (`options.loot`) se pose en dernier
 * (`placeBossLoot`).
 *
 * Le héros (`options.hero`) façonne aussi la partition : faute de partoche,
 * Mentor of Satan ne tire les notes du boss que des cases fragiles du joueur ;
 * Nightmares Bearer les y tire `HERO_RULES.nightmaresBearer.weight` fois plus
 * souvent et nimbe celles qui y tombent (`nightmare`) ; Hope Smasher en révèle
 * une part (`hinted`, `HERO_RULES.hopeSmasher.chance`). Les notes bonus restent
 * libres.
 *
 * Retaillée (`options.from`), une partition en cours garde ses notes déjà
 * parties, et tout ce qui les précède ; les suivantes sont tirées à nouveau
 * selon les autres options, au même calendrier, dans le prolongement des
 * premières (ni la touche ni le couloir de leurs notes tenues ou bonus) : c'est
 * ainsi qu'agissent bière et partoche tombées en butin en plein combat.
 */
export function createBossChart(
  level: LevelConfig,
  tuning: Tuning,
  random: Random,
  startAt: number,
  rules: ChartRules = BOSS_RULES,
  options: BossChartOptions = {},
): BossNote[] {
  const cut = options.from ? cutChart(options.from.notes, options.from.at) : null
  if (options.from && !cut) return placeBossLoot(options.from.notes, options.loot ?? [])
  // Partition retaillée : ce qui reste (notes parties, et tout ce qui les précède).
  const kept = cut?.kept ?? []
  const keptSlots = kept.filter(isSlot)
  // Notes bonus intercalées déjà posées : leur couloir n'appartient qu'à elles.
  const keptLanes = kept.filter((note) => note.bonus && !note.onBeat)
  const first = keptSlots.length
  const count = Math.max(
    0,
    bossChartLength(rules, options.extraLife) - kept.filter((note) => !note.bonus).length,
  )
  const positions = options.positions ?? []
  const inPartition = (note: Pick<BossNote, 'stringIndex' | 'fret'>) =>
    positions.some((p) => p.stringIndex === note.stringIndex && p.fret === note.fret)
  const hero = options.hero ?? { id: 'none', focus: [] }
  const onFocus = (note: Pick<BossNote, 'stringIndex' | 'fret'>) =>
    hero.focus.some((p) => p.stringIndex === note.stringIndex && p.fret === note.fret)
  // Cases d'où tirer les notes du boss : celles de la partoche, sinon les cases
  // fragiles de Mentor of Satan, sinon tout le manche.
  const pool = positions.length > 0 ? positions : hero.id === 'mentor-of-satan' ? hero.focus : []
  // Nightmares Bearer : ses cases fragiles pèsent plus lourd au tirage.
  const weightOf =
    hero.id === 'nightmares-bearer' && hero.focus.length > 0
      ? (p: FretPosition) => (onFocus(p) ? HERO_RULES.nightmaresBearer.weight : 1)
      : undefined
  const onBeat = rules.bonus.onBeat === true
  // Les notes du boss d'abord, chacune différente de la précédente et proche
  // d'elle ; avec la partoche, tirées parmi ses cases. Sur le temps, une note
  // bonus prend parfois la place de l'une d'elles (jamais la première), tirée
  // de la même façon mais hors partoche. Retaillées, elles reprennent le
  // calendrier de la première note écartée.
  const regular: BossNote[] = [...keptSlots]
  let previous: Placed | null = keptSlots.at(-1) ?? null
  const firstLaunchAt = cut ? cut.next.launchAt : startAt + rules.startDelayMs
  for (let slot = 0, bossNotes = 0; bossNotes < count; slot++) {
    const bonus = onBeat && (slot > 0 || first > 0) && random() < rules.bonus.chance
    previous = nearPosition(
      previous,
      level,
      tuning,
      random,
      rules,
      bonus ? [] : pool,
      bonus ? undefined : weightOf,
    )
    const launchAt = firstLaunchAt + slot * rules.intervalMs
    regular.push({
      id: 0,
      ...previous,
      launchAt,
      hitAt: launchAt + rules.travelMs,
      ...(bonus ? { bonus: true as const, onBeat: true as const } : {}),
    })
    if (!bonus) bossNotes++
  }
  const total = regular.length
  // Certaines se tiennent, une à la fois : aucune ne commence avant que la
  // touche de la précédente ait été relâchée.
  // Deux notes tenues à l'écran en même temps ne partagent pas non plus de couloir.
  // Seules les notes naturelles se tiennent : au clavier, un dièse tenu garderait
  // Maj enfoncée, et toutes les notes jouées pendant ce temps deviendraient dièses.
  const holds: BossNote[] = kept.filter((note) => note.holdMs)
  let freeAt = Math.max(
    Number.NEGATIVE_INFINITY,
    ...holds.map((hold) => hold.hitAt + (hold.holdMs ?? 0) + rules.hold.keyGapMs),
  )
  for (let i = first; i < total; i++) {
    if (regular[i].bonus) continue
    if (regular[i].hitAt <= freeAt || isSharp(regular[i].pc) || random() >= rules.hold.chance) {
      continue
    }
    const hold = { ...regular[i], holdMs: rules.hold.durationMs }
    // Ni dans celui d'une note bonus déjà posée (partition retaillée).
    const sharesLane = [...holds, ...keptLanes].some(
      (other) =>
        other.fret === hold.fret && overlaps(onScreen(other, rules), onScreen(hold, rules)),
    )
    if (sharesLane) continue
    regular[i] = hold
    holds.push(hold)
    freeAt = hold.hitAt + rules.hold.durationMs + rules.hold.keyGapMs
  }
  // Pendant un maintien, aucune autre note ne demande sa touche ni ne monte dans
  // son couloir : celles qui le feraient changent de case. Retaillées, les
  // nouvelles notes évitent aussi le couloir des notes bonus déjà posées, et la
  // première d'entre elles la touche de celle qui la précède.
  const obstacles = [...holds, ...keptLanes]
  const before = kept.at(-1)
  for (let i = first; i < total; i++) {
    const note = regular[i]
    const seam = i === first && before?.bonus && !before.onBeat ? before : null
    if (note.holdMs || (!clashes(note, obstacles, rules) && note.pc !== seam?.pc)) continue
    const neighbours = [regular[i - 1], seam, regular[i + 1]].filter((n): n is BossNote => !!n)
    const preferred = note.bonus ? [] : pool
    // Le couloir d'une note bonus déjà posée n'appartient qu'à elle : tant
    // qu'elle est à l'écran, plutôt s'écarter un peu des voisines que d'y monter.
    const strict = keptLanes.some((lane) => overlaps(onScreen(lane, rules), onScreen(note, rules)))
    const position = freePosition(
      note,
      neighbours,
      obstacles,
      level,
      tuning,
      random,
      rules,
      preferred,
      strict,
    )
    if (position) regular[i] = { ...note, ...position }
  }
  // Héros : sur les cases fragiles, Nightmares Bearer nimbe les notes du boss,
  // Hope Smasher en révèle une part (un tirage par note, pour lui seul).
  if (hero.id === 'nightmares-bearer' || hero.id === 'hope-smasher') {
    for (let i = first; i < total; i++) {
      const note = regular[i]
      if (note.bonus || !onFocus(note)) continue
      if (hero.id === 'nightmares-bearer') regular[i] = { ...note, nightmare: true }
      else if (random() < HERO_RULES.hopeSmasher.chance) regular[i] = { ...note, hinted: true }
    }
  }
  // Partoche : les notes restées sur ses cases valent double.
  if (positions.length > 0) {
    for (let i = first; i < total; i++) {
      if (!regular[i].bonus && inPartition(regular[i]))
        regular[i] = { ...regular[i], partition: true }
    }
  }
  // Puis, hors cadence, les notes bonus, à mi-chemin de la suivante (jamais
  // après la dernière), chacune placée parmi toutes les notes déjà posées.
  const notes = [...keptLanes, ...regular]
  for (let i = first; !onBeat && i < total - 1; i++) {
    if (random() >= rules.bonus.chance) continue
    const hitAt = regular[i].hitAt + rules.intervalMs / 2
    const timing = { launchAt: hitAt - rules.bonus.travelMs, hitAt, bonus: true as const }
    // Ni la touche de ses voisines, ni celle d'une note tenue pendant ce temps.
    const neighbours = [regular[i], regular[i + 1]]
    const held = holds.filter((h) => holdsKey(h, hitAt, rules)).map((h) => h.pc)
    const position = bonusPosition(timing, neighbours, held, notes, level, tuning, random, rules)
    if (position) notes.push({ id: 0, ...position, ...timing })
  }
  const sorted = notes
    .sort((a, b) => a.hitAt - b.hitAt)
    .map((note, index) => (note.id === index + 1 ? note : { ...note, id: index + 1 }))
  return placeBossLoot(sorted, options.loot ?? [])
}

/** Note de la cadence : une note du boss, ou une note bonus sur le temps, à sa place. */
const isSlot = (note: BossNote) => !note.bonus || note.onBeat === true

/**
 * Coupe d'une partition en cours, à l'instant `at` : `kept`, ses notes jusqu'à
 * la dernière partie (incluse) et jusqu'à la note de la cadence suivante
 * (exclue), à garder telles quelles ; `next`, cette note, la première à tirer
 * à nouveau. `null` si plus aucune note de la cadence n'est à partir.
 */
function cutChart(
  notes: readonly BossNote[],
  at: number,
): { kept: BossNote[]; next: BossNote } | null {
  let last = -1
  notes.forEach((note, index) => {
    if (note.launchAt <= at) last = index
  })
  for (let index = last + 1; index < notes.length; index++) {
    if (isSlot(notes[index])) return { kept: notes.slice(0, index), next: notes[index] }
  }
  return null
}

/** Variantes de la partition, selon les consommables du joueur. */
export interface BossChartOptions {
  /** Partoche de l'enfer : cases d'où sont tirées les notes du boss (les notes bonus restent libres). */
  positions?: readonly FretPosition[]
  /** Vie rendue en cours de combat (médiator neuf) : la partition s'allonge d'autant. */
  extraLife?: number
  /** Butin : chaque consommable, et le rang de la note du boss qui le porte (voir `planBossLoot`). */
  loot?: readonly BossLootDrop[]
  /**
   * Partition en cours à retailler à l'instant `at` : ses notes déjà parties
   * restent, les suivantes sont tirées à nouveau (voir `createBossChart`).
   */
  from?: { notes: readonly BossNote[]; at: number }
  /** Héros du combat (voir `BossPerks.hero`) et cases fragiles du joueur. */
  hero?: { id: HeroId; focus: readonly FretPosition[] }
}

type Timing = Pick<BossNote, 'launchAt' | 'hitAt' | 'bonus' | 'onBeat' | 'holdMs'>

type Placed = Pick<BossNote, 'stringIndex' | 'fret' | 'pc'>

/** Toutes les cases du niveau, avec leur note (sans les dièses d'un niveau à notes naturelles). */
function levelPositions(level: LevelConfig, tuning: Tuning): Placed[] {
  const all: Placed[] = []
  for (const stringIndex of level.strings) {
    for (let fret = level.frets.min; fret <= level.frets.max; fret++) {
      if (!allowsPosition(level, stringIndex, fret, tuning)) continue
      all.push({ stringIndex, fret, pc: pitchClassAt(tuning, stringIndex, fret) })
    }
  }
  return all
}

/** Écart (en cases) entre `fret` et la plus éloignée des notes `refs`. */
const farthest = (fret: number, refs: readonly Pick<BossNote, 'fret'>[]) =>
  refs.reduce((gap, ref) => Math.max(gap, Math.abs(fret - ref.fret)), 0)

/**
 * Parmi `candidates`, celles à `reach` cases au plus de chacune des notes
 * `refs` ; à défaut, les plus proches d'entre elles. Vide seulement si
 * `candidates` l'est.
 */
function closest<T extends Pick<BossNote, 'fret'>>(
  candidates: readonly T[],
  refs: readonly Pick<BossNote, 'fret'>[],
  reach: number,
): T[] {
  const near = candidates.filter((c) => farthest(c.fret, refs) <= reach)
  if (near.length > 0 || candidates.length === 0) return near
  const best = Math.min(...candidates.map((c) => farthest(c.fret, refs)))
  return candidates.filter((c) => farthest(c.fret, refs) === best)
}

/**
 * Note suivante de la partition : une autre note que `previous`, à `reach`
 * cases d'elle au plus (sinon, au plus près). Avec la partoche ou Mentor of
 * Satan (`preferred`), tirée parmi leurs cases ; avec des poids (`weightOf`,
 * Nightmares Bearer), certaines sortent plus souvent que d'autres.
 */
function nearPosition(
  previous: Placed | null,
  level: LevelConfig,
  tuning: Tuning,
  random: Random,
  rules: Pick<ChartRules, 'reachFrets' | 'distinctFret'>,
  preferred: readonly FretPosition[],
  weightOf?: (position: FretPosition) => number,
): Placed {
  const allowed = preferred.filter((p) => allowsPosition(level, p.stringIndex, p.fret, tuning))
  const pool =
    allowed.length > 0
      ? allowed.map((p) => ({ ...p, pc: pitchClassAt(tuning, p.stringIndex, p.fret) }))
      : levelPositions(level, tuning)
  const other = pool.filter((c) => !previous || c.pc !== previous.pc)
  // Derniers paliers : jamais la case de la précédente, si une autre convient.
  const apart = other.filter((c) => !previous || !rules.distinctFret || c.fret !== previous.fret)
  const candidates = apart.length > 0 ? apart : other.length > 0 ? other : pool
  const near = previous ? closest(candidates, [previous], rules.reachFrets) : candidates
  return weightOf ? weightedPick(near, weightOf, random) : pick(near, random)
}

/** Tirage pondéré parmi `items` (non vide), chacun selon son poids `weightOf`. */
function weightedPick<T extends FretPosition>(
  items: readonly T[],
  weightOf: (item: T) => number,
  random: Random,
): T {
  const weights = items.map(weightOf)
  let roll = random() * weights.reduce((sum, w) => sum + w, 0)
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i]
    if (roll < 0) return items[i]
  }
  return items[items.length - 1]
}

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

/**
 * Touche injouable pendant le maintien d'une note tenue de classe `held` : la
 * sienne, et le dièse de la même lettre (Do tenu → ni Do ni Do♯), qui demande
 * la même touche avec Maj ou une autre touche voisine sous le même doigt.
 */
export function blockedByHold(held: PitchClass, pc: PitchClass): boolean {
  return pc === held || (NOTES[pc].sharp && NOTES[pc].letter === NOTES[held].letter)
}

/** La note demande la touche d'une note tenue, ou monte dans son couloir pendant qu'elle est à l'écran. */
function clashes(note: BossNote, holds: readonly BossNote[], rules: ChartRules): boolean {
  return holds.some(
    (hold) =>
      hold !== note &&
      hold.hitAt !== note.hitAt &&
      ((blockedByHold(hold.pc, note.pc) && holdsKey(hold, note.hitAt, rules)) ||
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
  /** Jamais dans un couloir occupé, quitte à s'écarter un peu des voisines. */
  strict = false,
): Pick<BossNote, 'stringIndex' | 'fret' | 'pc'> | null {
  const span = onScreen(note, rules)
  const blockedFrets = new Set(
    holds.filter((hold) => overlaps(onScreen(hold, rules), span)).map((hold) => hold.fret),
  )
  // Derniers paliers : ni la case de la note d'avant, ni celle d'après, même
  // faute de couloir libre (beaucoup de notes en vol quand la course est lente).
  const neighbourFrets = new Set(rules.distinctFret ? neighbours.map((n) => n.fret) : [])
  const blockedPcs = new Set(neighbours.map((n) => n.pc))
  const heldPcs = holds.filter((hold) => holdsKey(hold, note.hitAt, rules)).map((hold) => hold.pc)
  // À portée de ses voisines, pour garder les notes groupées ; s'il le faut,
  // dans le couloir d'une note tenue plutôt que loin d'elles (mais jamais sur
  // une touche bloquée, ni sur le dièse d'une note tenue).
  const keys = levelPositions(level, tuning).filter(
    (c) =>
      !blockedPcs.has(c.pc) &&
      !heldPcs.some((held) => blockedByHold(held, c.pc)) &&
      !neighbourFrets.has(c.fret),
  )
  const lanes = keys.filter((c) => !blockedFrets.has(c.fret))
  const inReach = (c: Placed) => farthest(c.fret, neighbours) <= rules.reachFrets
  const candidates = lanes.some(inReach)
    ? lanes.filter(inReach)
    : !strict && keys.some(inReach)
      ? keys.filter(inReach)
      : closest(lanes, neighbours, rules.reachFrets)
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
 * touche diffère aussi de celles de ses deux voisines (`neighbours`) et des
 * notes tenues (`held`). `null` si
 * aucune position ne convient : le bonus saute son tour (jamais avec le niveau
 * actuel, dont les douze cases en laissent toujours de libres).
 */
function bonusPosition(
  timing: Timing,
  neighbours: readonly BossNote[],
  /** Notes tenues à son instant : ni leur touche, ni leur dièse. */
  held: readonly PitchClass[],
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
  const free = levelPositions(level, tuning).filter(
    (c) =>
      !frets.has(c.fret) &&
      !neighbours.some((note) => note.pc === c.pc) &&
      !held.some((pc) => blockedByHold(pc, c.pc)),
  )
  // À portée des deux notes qu'elle sépare, pour garder les notes groupées :
  // faute de place, elle saute son tour.
  const candidates = free.filter((c) => farthest(c.fret, neighbours) <= rules.reachFrets)
  return candidates.length > 0 ? pick(candidates, random) : null
}
