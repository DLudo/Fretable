import { describe, expect, it } from 'vitest'

import { assign, IDLE_SLOT, ORB_SLOTS, type Slot } from '../violet-orbs'

const idle: readonly Slot[] = Array(ORB_SLOTS).fill(IDLE_SLOT)
const note = (id: number, fret = 5) => ({ id, stringIndex: 2, fret })

describe('orbes des notes violettes', () => {
  it("nimbent la note violette d'une orbe libre", () => {
    const slots = assign(idle, note(7), null, 990, 1000)
    expect(slots[0]).toMatchObject({ id: 7, fret: 5, active: true })
    expect(slots[1].active).toBe(false)
  })

  it('font exploser celle de la note trouvée, le temps de son explosion', () => {
    const shown = assign(idle, note(7), null, 990, 1000)
    const hit = assign(shown, null, 7, 990, 2000)
    expect(hit[0]).toMatchObject({ id: 7, active: false, freeAt: 2990 })
  })

  it('libèrent vite celle de la note manquée', () => {
    const shown = assign(idle, note(7), null, 990, 1000)
    const missed = assign(shown, null, 6, 990, 2000)
    expect(missed[0].active).toBe(false)
    expect(missed[0].freeAt).toBeLessThan(2400)
  })

  it("prennent l'autre orbe quand une note violette suit pendant l'explosion", () => {
    const first = assign(idle, note(7), null, 990, 1000)
    const second = assign(assign(first, null, 7, 990, 2000), note(8, 9), 7, 990, 2300)
    expect(second[0]).toMatchObject({ id: 7, active: false })
    expect(second[1]).toMatchObject({ id: 8, fret: 9, active: true })
  })

  it("reprennent l'orbe qui part depuis le plus longtemps quand aucune n'est libre", () => {
    let slots = assign(idle, note(1), null, 990, 0)
    slots = assign(slots, note(2), 1, 990, 100)
    slots = assign(slots, note(3), 2, 990, 200)
    expect(slots[0]).toMatchObject({ id: 3, active: true })
    expect(slots[1]).toMatchObject({ id: 2, active: false })
  })

  it('gardent la même orbe tant que la note reste', () => {
    const shown = assign(idle, note(7), null, 990, 1000)
    expect(assign(shown, note(7), null, 990, 1500)).toEqual(shown)
  })
})
