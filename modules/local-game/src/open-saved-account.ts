import type { GameParts, LootKeys } from '@vers/play/contract';
import { deriveCraftKey, deriveNodeKey, deriveStageKey } from '@vers/rolls';
import type { DeriveKey } from '@vers/rolls';
import { createQueries } from '@vers/sqlite';
import type { SQLiteFile } from '@vers/sqlite';
import type { SaveTables } from './tables/save.generated';

const save = createQueries<SaveTables>();

export function openSavedAccount(
  file: SQLiteFile,
  random: GameParts['random'],
): LootKeys & { readonly accountID: string } {
  const identity = file.run((tx) => {
    const [saved] = tx.all(save.selectFrom('save_identity').select(['account_id', 'loot_root']));

    if (saved) {
      return saved;
    }

    const created = { account_id: random(16).toHex(), loot_root: Uint8Array.from(random(32)) };

    tx.all(save.insertInto('save_identity').values(created));

    return created;
  });

  const createReader = (derive: DeriveKey) => (avatarID: string, subject: string) =>
    Promise.resolve({ kind: 'key' as const, key: derive(identity.loot_root, avatarID, subject) });

  return {
    accountID: identity.account_id,
    readStageKey: createReader(deriveStageKey),
    readCraftKey: createReader(deriveCraftKey),
    readNodeKey: createReader(deriveNodeKey),
  };
}
