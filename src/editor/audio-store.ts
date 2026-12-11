/*
 * Bande audio du morceau en cours, gardée dans le navigateur (IndexedDB) : un
 * fichier de plusieurs mégaoctets ne tient pas dans le stockage local, où ne
 * reste que le morceau.
 */

const DATABASE = 'fretslayer-song-editor'
const STORE = 'files'
const KEY = 'audio'

export interface StoredAudio {
  name: string
  blob: Blob
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB indisponible'))
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(database.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result as T)
      request.onerror = () => reject(request.error)
    })
  } finally {
    database.close()
  }
}

/** Garde la bande audio ; sans stockage disponible, elle ne vit que le temps de la page. */
export async function saveAudio(audio: StoredAudio): Promise<void> {
  try {
    await run('readwrite', (store) => store.put(audio, KEY))
  } catch {
    /* navigation privée, stockage plein : tant pis pour la prochaine visite */
  }
}

export async function loadAudio(): Promise<StoredAudio | null> {
  try {
    const stored = await run<StoredAudio | undefined>('readonly', (store) => store.get(KEY))
    return stored && stored.blob instanceof Blob ? stored : null
  } catch {
    return null
  }
}

export async function clearAudio(): Promise<void> {
  try {
    await run('readwrite', (store) => store.delete(KEY))
  } catch {
    /* rien à effacer */
  }
}
