import { describe, expect, it } from 'vitest'

import {
  assignKey,
  bindableKey,
  DEFAULT_KEY_BINDINGS,
  findConflicts,
  isDefaultBindings,
  keyHint,
  keyLabel,
  parseKeyBindings,
  resolveKey,
  type KeyBindings,
} from '@/game/input/keymap'

describe('clavier', () => {
  it('associe q s d j k l m à Do Ré Mi Fa Sol La Si', () => {
    expect(['q', 's', 'd', 'j', 'k', 'l', 'm'].map((k) => resolveKey(k, false))).toEqual(
      [0, 2, 4, 5, 7, 9, 11].map((pc) => ({ kind: 'note', pc, natural: pc, sharp: false })),
    )
  })

  it('active le dièse avec Maj', () => {
    expect(resolveKey('Q', true)).toEqual({ kind: 'note', pc: 1, natural: 0, sharp: true })
    expect(resolveKey('J', true)).toEqual({ kind: 'note', pc: 6, natural: 5, sharp: true })
    expect(resolveKey('L', true)).toEqual({ kind: 'note', pc: 10, natural: 9, sharp: true })
  })

  it('refuse Mi♯ et Si♯', () => {
    expect(resolveKey('D', true)).toEqual({ kind: 'no-sharp', natural: 4 })
    expect(resolveKey('M', true)).toEqual({ kind: 'no-sharp', natural: 11 })
  })

  it('ignore les autres touches et le verrouillage majuscule', () => {
    expect(resolveKey('a', false)).toBeNull()
    expect(resolveKey('f', true)).toBeNull()
    expect(resolveKey('Q', false)).toEqual({ kind: 'note', pc: 0, natural: 0, sharp: false })
  })

  it('fournit les raccourcis à afficher', () => {
    expect(keyHint(0)).toBe('Q')
    expect(keyHint(1)).toBe('⇧Q')
    expect(keyHint(11)).toBe('M')
    expect(keyHint(10)).toBe('⇧L')
  })
})

describe('touches réglables', () => {
  const custom: KeyBindings = assignKey(DEFAULT_KEY_BINDINGS, 0, {
    key: 'A',
    code: 'KeyQ',
  }).bindings

  it('joue la note sur la nouvelle touche, au caractère ou à l’emplacement', () => {
    expect(resolveKey('a', false, custom)).toEqual({
      kind: 'note',
      pc: 0,
      natural: 0,
      sharp: false,
    })
    expect(resolveKey({ key: '@', code: 'KeyQ' }, true, custom)).toEqual({
      kind: 'note',
      pc: 1,
      natural: 0,
      sharp: true,
    })
    expect(resolveKey('q', false, custom)).toBeNull()
  })

  it('échange les touches quand la nouvelle est déjà prise', () => {
    const result = assignKey(DEFAULT_KEY_BINDINGS, 0, { key: 's' })
    expect(result.swapped).toEqual({ pc: 2, binding: { key: 'q' } })
    expect(result.bindings.notes[0]).toEqual({ key: 's' })
    expect(result.bindings.notes[2]).toEqual({ key: 'q' })
    expect(findConflicts(result.bindings)).toEqual([])
  })

  it('libère la note qui tenait la touche si la note réglée n’en avait pas', () => {
    const result = assignKey(DEFAULT_KEY_BINDINGS, 1, { key: 'q' })
    expect(result.swapped).toEqual({ pc: 0, binding: null })
    expect(result.bindings.notes[0]).toBeUndefined()
    expect(resolveKey('q', true, result.bindings)).toEqual({
      kind: 'note',
      pc: 1,
      natural: 0,
      sharp: true,
    })
  })

  it('donne une touche directe aux dièses et peut couper Maj', () => {
    const direct = assignKey(DEFAULT_KEY_BINDINGS, 6, { key: 'u' }).bindings
    expect(keyHint(6, direct)).toBe('U')
    expect(keyHint(1, direct)).toBe('⇧Q')
    const noShift = { ...direct, shiftSharps: false }
    expect(keyHint(1, noShift)).toBeNull()
    expect(resolveKey('q', true, noShift)).toEqual({
      kind: 'note',
      pc: 0,
      natural: 0,
      sharp: false,
    })
    expect(resolveKey('m', true, noShift)).toEqual({
      kind: 'note',
      pc: 11,
      natural: 11,
      sharp: false,
    })
  })

  it('détecte les conflits et refuse des réglages stockés en conflit', () => {
    const broken: KeyBindings = { notes: { 0: { key: 'q' }, 2: { key: 'q' } }, shiftSharps: true }
    expect(findConflicts(broken)).toEqual([[0, 2]])
    expect(parseKeyBindings(JSON.stringify(broken))).toEqual(DEFAULT_KEY_BINDINGS)
  })

  it('relit des réglages stockés et ignore les touches réservées', () => {
    const stored = {
      notes: { 0: { key: 'A', code: 'KeyQ' }, 2: { key: 'Enter' } },
      shiftSharps: false,
    }
    expect(parseKeyBindings(JSON.stringify(stored))).toEqual({
      notes: { 0: { key: 'a', code: 'KeyQ' } },
      shiftSharps: false,
    })
    expect(parseKeyBindings('pas du json')).toEqual(DEFAULT_KEY_BINDINGS)
    expect(isDefaultBindings(DEFAULT_KEY_BINDINGS)).toBe(true)
    expect(isDefaultBindings(custom)).toBe(false)
  })

  it('accepte les caractères, flèches et touches de fonction, pas Entrée ni Espace', () => {
    expect(['a', ';', 'ArrowUp', 'F5', 'Backspace'].map(bindableKey)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ])
    expect(['Enter', ' ', 'Escape', 'Tab', 'Shift', 'Dead'].map(bindableKey)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
    ])
    expect(keyLabel('arrowup')).toBe('↑')
  })
})
