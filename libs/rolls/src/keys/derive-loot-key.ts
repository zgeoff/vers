import { formatID } from '../format-id';
import { deriveKey } from './derive-key';

export function deriveLootKey(root: Uint8Array, avatarID: string): Uint8Array {
  return deriveKey(root, `vers/loot-key/v1|${formatID(avatarID)}`);
}
