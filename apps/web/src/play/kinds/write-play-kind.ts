import type { PlayKind } from '@vers/game-client/game';
import { KIND_KEY } from './constants';

// the next page of this browser plays this kind
export function writePlayKind(storage: Pick<Storage, 'setItem'>, kind: PlayKind): void {
  storage.setItem(KIND_KEY, kind);
}
