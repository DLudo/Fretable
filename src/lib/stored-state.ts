import { useSyncExternalStore } from 'react'

/**
 * État tenu en mémoire et recopié dans le stockage du navigateur quand il est
 * disponible (navigation privée, stockage bloqué : la page garde son état, sans
 * le conserver). Chaque changement relit d'abord le stockage, pour ne rien
 * écraser de ce qu'un autre onglet y a écrit, et les écritures d'un autre
 * onglet sont suivies.
 */
export interface StoredState<T> {
  /** État courant, lu une fois dans le stockage puis tenu en mémoire. */
  read(): T
  /** Change l'état d'un geste, sur l'état relu du stockage ; `update` rend `null` pour ne rien changer. */
  update(update: (state: T) => T | null): T
  /** Remet l'état à vide (tests, réglages). */
  reset(): void
  subscribe(listener: () => void): () => void
  empty: T
}

/** `parse` relit la valeur stockée (`null` : rien de stocké) et rend `empty` si elle est illisible. */
export function createStoredState<T>(
  key: string,
  parse: (raw: string | null) => T,
  empty: T,
): StoredState<T> {
  let state: T | null = null
  let storable = true
  const listeners = new Set<() => void>()

  const load = (): T => {
    try {
      return parse(window.localStorage.getItem(key))
    } catch {
      return empty
    }
  }
  const read = (): T => {
    state ??= typeof window === 'undefined' ? empty : load()
    return state
  }
  const commit = (next: T) => {
    state = next
    try {
      window.localStorage.setItem(key, JSON.stringify(next))
      storable = true
    } catch {
      storable = false
    }
    listeners.forEach((listener) => listener())
  }

  return {
    empty,
    read,
    update(update) {
      const fresh = storable && typeof window !== 'undefined' ? load() : read()
      state = fresh
      const next = update(fresh)
      if (next) commit(next)
      return next ?? fresh
    },
    reset: () => commit(empty),
    subscribe(listener) {
      listeners.add(listener)
      const onStorage = (event: StorageEvent) => {
        if (event.key !== key) return
        state = parse(event.newValue)
        listener()
      }
      window.addEventListener('storage', onStorage)
      return () => {
        listeners.delete(listener)
        window.removeEventListener('storage', onStorage)
      }
    },
  }
}

/** État courant d'un `StoredState`, mis à jour à chaque changement (y compris depuis un autre onglet). */
export function useStoredState<T>(store: StoredState<T>): T {
  return useSyncExternalStore(store.subscribe, store.read, () => store.empty)
}
