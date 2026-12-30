import { createMemoryStorage } from './store/create-memory-storage';
import { createPlayStore, writerKey } from './store/create-play-store';
import type { PlayStore } from './types';

export function createWriter(store: PlayStore, accountID: string, current?: () => boolean) {
  const root: Partial<ReturnType<typeof createPlayStore>> = store;
  const bind = root[writerKey];

  if (!bind) {
    throw new Error('Unknown play store');
  }

  return bind(accountID, current);
}

export function createMemoryPlayStore() {
  return createPlayStore(createMemoryStorage());
}
