import { unbuilt } from '@vers/caller';
import type { LootKeys } from '@vers/play/contract';

export function createSavedKeys(root: Uint8Array): LootKeys {
  if (root.byteLength !== 32) {
    throw new RangeError('Expected a 32-byte root');
  }

  return { readStageKey: unbuilt, readNodeKey: unbuilt, readCraftKey: unbuilt };
}
