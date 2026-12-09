import { HERO_RULES } from '@/game/config'
import type { BossJudgement, BossNote, BossPerks } from './types'

/**
 * Facteur du héros sur les points d'une frappe réussie contre le boss (voir
 * `BOSS_HEROES`), par-dessus le combo, la partoche et les lampes ; 1 sans
 * effet. Les pouvoirs s'y transposent au rythme du combat :
 * - Hope Smasher : une note révélée (`BossNote.hinted`) rapporte moins ;
 * - Eater of Sanity : tout rapporte plus, sauf une frappe jugée
 *   `HERO_RULES.eaterOfSanity.bossZeroJudgement`, le temps de réaction n'ayant
 *   pas cours ici, qui ne vaut rien ;
 * - Nightmares Bearer : une note nimbée (`BossNote.nightmare`) rapporte plus ;
 * - Mentor of Satan : chaque note du boss (pas les notes bonus) rapporte plus.
 */
export function bossHeroFactor(
  perks: Pick<BossPerks, 'hero'>,
  note: Pick<BossNote, 'bonus' | 'hinted' | 'nightmare'> | undefined,
  judgement: BossJudgement,
): number {
  switch (perks.hero) {
    case 'hope-smasher':
      return note?.hinted ? HERO_RULES.hopeSmasher.scoreFactor : 1
    case 'eater-of-sanity':
      return judgement === HERO_RULES.eaterOfSanity.bossZeroJudgement
        ? 0
        : HERO_RULES.eaterOfSanity.scoreFactor
    case 'nightmares-bearer':
      return note?.nightmare ? HERO_RULES.nightmaresBearer.scoreFactor : 1
    case 'mentor-of-satan':
      return note?.bonus ? 1 : HERO_RULES.mentorOfSatan.scoreFactor
    default:
      return 1
  }
}

/**
 * Facteur du héros sur les points d'une note tenue jusqu'au bout : Eater of
 * Sanity seul, puisque tout rapporte plus avec lui ; 1 sinon.
 */
export function bossHeroHoldFactor(perks: Pick<BossPerks, 'hero'>): number {
  return perks.hero === 'eater-of-sanity' ? HERO_RULES.eaterOfSanity.scoreFactor : 1
}
