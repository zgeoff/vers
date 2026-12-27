import { deriveKey } from './derive-key';
import { deriveLootKey } from './derive-loot-key';

export function deriveCraftKey(
  root: Uint8Array,
  crafterID: string,
  burntItemID: string,
): Uint8Array {
  if (!/^[0-9a-f]{64}(?::(?:0|[1-9][0-9]*):[A-Za-z0-9_/-]+)?$/u.test(burntItemID)) {
    throw new TypeError('Invalid burnt item ID');
  }

  return deriveKey(deriveLootKey(root, crafterID), `vers/craft-key/v1|${burntItemID}`);
}
