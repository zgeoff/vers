import type { PlayKind } from '../device/types';
import { KIND_KEY } from './constants';

// an account's avatars, until the player picks a completely offline one
export function readPlayKind(storage: Pick<Storage, 'getItem'>): PlayKind {
  return storage.getItem(KIND_KEY) === 'offline' ? 'offline' : 'account';
}
