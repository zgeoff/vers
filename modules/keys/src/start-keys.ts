import { openLink } from '@vers/caller';
import { deriveCraftKey, deriveNodeKey, deriveStageKey } from '@vers/rolls';
import type { DeriveKey } from '@vers/rolls';
import type { KeysParts } from './types';

export async function startKeys(parts: KeysParts) {
  const root = Uint8Array.from(parts.root);

  const createReader = (derive: DeriveKey) => (avatarID: string, subject: string) =>
    Promise.resolve({ kind: 'key' as const, key: derive(root, avatarID, subject) });

  const running = await openLink(parts.link, {
    readStageKey: createReader(deriveStageKey),
    readCraftKey: createReader(deriveCraftKey),
    readNodeKey: createReader(deriveNodeKey),
  });

  return running;
}
