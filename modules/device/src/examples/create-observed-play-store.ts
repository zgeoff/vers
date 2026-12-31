import { createMemoryStorage } from '../store/create-memory-storage';
import { createPlayStore, writerKey } from '../store/create-play-store';
import type { PlayStorage, PlayStore } from '../types';

export function createObservedPlayStore(
  onSaved: (...args: Parameters<PlayStore['writeLinks']>) => void,
  storage: PlayStorage = createMemoryStorage(),
  playFormat?: number,
): PlayStore {
  const root = createPlayStore(storage, playFormat);

  const observe = (store: PlayStore): PlayStore => ({
    ...store,
    async writeLinks(from, write) {
      const result = await store.writeLinks(from, write);

      if (result.kind === 'saved') {
        try {
          onSaved(structuredClone(from), structuredClone(write));
        } catch {
          // Observation cannot change an already committed save.
        }
      }

      return result;
    },
  });

  return Object.assign(observe(root), {
    [writerKey]: (accountID: string, current?: () => boolean) =>
      observe(root[writerKey](accountID, current)),
  });
}
