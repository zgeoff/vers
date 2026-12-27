import { deriveKey } from './derive-key';
import { deriveLootKey } from './derive-loot-key';

export function deriveStageKey(
  root: Uint8Array,
  avatarID: string,
  closingEntryID: string,
): Uint8Array {
  if (!/^[0-9a-f]{64}$/u.test(closingEntryID)) {
    throw new TypeError('Invalid closing entry ID');
  }

  return deriveKey(deriveLootKey(root, avatarID), `vers/stage-key/v1|${closingEntryID}`);
}
