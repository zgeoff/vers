import type { PlayStore } from '../types';
import type { createPlayStore } from './create-play-store';
import { writerKey } from './create-play-store';

export function createWriter(store: PlayStore, accountID: string, current?: () => boolean) {
  const root: Partial<ReturnType<typeof createPlayStore>> = store;
  const bind = root[writerKey];

  if (!bind) {
    throw new Error('Unknown play store');
  }

  return bind(accountID, current);
}
