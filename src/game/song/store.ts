import { createStoredState } from '@/lib/stored-state'
import { EMPTY_SONG, parseSong, type BossSong } from './song'

/** Morceau en cours d'écriture, gardé dans le navigateur entre deux visites de l'éditeur. */
const store = createStoredState<BossSong>(
  'fretslayer.song-editor.v1',
  (raw) => parseSong(raw) ?? EMPTY_SONG,
  EMPTY_SONG,
)

export const readSong = (): BossSong => store.read()

export const saveSong = (song: BossSong): void => {
  store.update(() => song)
}
