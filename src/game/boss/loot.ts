import { ITEM_RULES } from '@/game/config'
import { pick, type Random } from '@/game/engine/challenge'
import { planLoot } from '@/game/engine/loot'
import type { ConsumableId } from '@/game/items/catalog'
import type { BossNote, BossPerks } from './types'

/** Un consommable du butin d'un combat, et le rang de la note du boss qui le porte. */
export interface BossLootDrop {
  /** Rang parmi les notes du boss (notes bonus exclues), à partir de 0. */
  at: number
  id: ConsumableId
}

/**
 * Consommables qui changeraient encore quelque chose s'ils tombaient : ceux de
 * `pool` (la réserve du butin) dont l'effet n'agit pas déjà sur le combat.
 */
export function bossLootCandidates(
  perks: BossPerks,
  pool: readonly ConsumableId[],
): ConsumableId[] {
  return pool.filter((id) => {
    switch (id) {
      case 'lamps':
        return perks.scoreFactor === 1
      case 'partition':
        return perks.partition.length === 0 && perks.loot.partition.length > 0
      case 'pick':
        return !perks.revive
      case 'strings':
        return perks.loot.revealMs > 0 && perks.revealMs === 0
      case 'beer':
        return perks.bonusChance === 1
      case 'echo':
        return !perks.echo
    }
  })
}

/**
 * Butin d'un combat, la règle des parties classiques (`planLoot`) appliquée au
 * boss : leur nombre se tire entre les bornes de `LOOT_RULES.perTwoMinutes`,
 * ramenées à la durée d'un combat sans faute (`bossLife` notes du boss, une
 * toutes les `intervalMs`), et leurs places se répartissent au hasard sur ces
 * notes. Jamais sur la première, ni sur celle qui abattrait le boss au terme
 * d'un combat sans faute : chaque joueur croise donc tout le butin. Chacun est
 * tiré parmi `candidates`, sans remise : remporté, aucun ne rend un autre
 * inutile. Sans candidat, pas de butin (et pas de tirage).
 */
export function planBossLoot(
  rules: { bossLife: number; intervalMs: number },
  candidates: readonly ConsumableId[],
  random: Random,
): BossLootDrop[] {
  if (candidates.length === 0) return []
  const slots = planLoot(
    { durationMs: rules.bossLife * rules.intervalMs, targetCount: rules.bossLife - 1 },
    random,
  )
  const left = [...candidates]
  const drops: BossLootDrop[] = []
  for (const slot of slots) {
    if (left.length === 0) break
    const id = pick(left, random)
    left.splice(left.indexOf(id), 1)
    drops.push({ at: slot + 1, id })
  }
  return drops
}

/** Note du boss qui peut porter un butin : ni note bonus, ni note tenue (sa traînée a déjà son feu). */
const carriesLoot = (note: BossNote) => !note.bonus && !note.holdMs

/**
 * Pose le butin sur la partition : chaque consommable sur la note du boss de
 * son rang, ou la suivante qui peut le porter. Le résultat ne dépend que des
 * notes et du plan : une partition retaillée garde le butin des notes déjà
 * parties, et le repose sur les nouvelles.
 */
export function placeBossLoot(
  notes: readonly BossNote[],
  drops: readonly BossLootDrop[],
): BossNote[] {
  const placed: BossNote[] = notes.map(({ loot: _loot, ...note }) => note)
  const pending = [...drops].sort((a, b) => a.at - b.at)
  let rank = -1
  for (let i = 0; i < placed.length && pending.length > 0; i++) {
    if (placed[i].bonus) continue
    rank++
    if (pending[0].at <= rank && carriesLoot(placed[i])) {
      placed[i] = { ...placed[i], loot: pending.shift()!.id }
    }
  }
  return placed
}

/**
 * Applique un consommable remporté, sur-le-champ et pour le reste du combat.
 * Les cordes neuves s'arment (elles se déclencheront à la vie basse, aussitôt
 * si elle l'est déjà) ; bière et partoche changent les notes pas encore
 * parties, que `useBossGame` retaille (voir `BossState.reshapeDue`).
 */
export function applyBossLoot(perks: BossPerks, id: ConsumableId): BossPerks {
  switch (id) {
    case 'lamps':
      return { ...perks, scoreFactor: ITEM_RULES.lamps.scoreMultiplier }
    case 'partition':
      return { ...perks, partition: perks.loot.partition }
    case 'pick':
      return { ...perks, revive: true }
    case 'strings':
      return { ...perks, revealMs: perks.loot.revealMs }
    case 'beer':
      return { ...perks, bonusChance: ITEM_RULES.beer.triadChanceMultiplier }
    case 'echo':
      return { ...perks, echo: true }
  }
}

/** Le consommable change la partition à venir : elle est à retailler. */
export const reshapesChart = (id: ConsumableId) => id === 'beer' || id === 'partition'
