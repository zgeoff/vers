import type { AvatarID } from '@vers/ledger-contract';
import { statNames } from '@vers/stats/names';
import { readInUse } from '../gear/read-in-use';
import type { GameParts } from '../types';
import { craftFromContent } from '../versions/craft-from-content';
import type { createVersionStore } from '../versions/create-version-store';
import { play } from './play';

type LedgerParts = Pick<
  GameParts,
  'clock' | 'file' | 'keys' | 'limits' | 'random' | 'retired' | 'signer'
>;

// The ledger of one game file, with what it asks of the play beside it.
export async function createGameLedger(
  parts: LedgerParts,
  store: ReturnType<typeof createVersionStore>,
) {
  const storage = await import('@vers/ledger');

  const file = parts.file;

  const findAccountID = (avatarID: AvatarID) => {
    const query = play
      .selectFrom('play_avatars')
      .select('account_id')
      .where('id', '=', avatarID)
      .where('deleted_at_ms', 'is', null);

    return file.run((tx) => tx.all(query))[0]?.account_id ?? null;
  };

  const ledger = storage.createLedger(
    file,
    {
      findAccountID,
      isSigned: parts.signer.isSigned,
      readCraftKey: parts.keys.readCraftKey,
      createGrantID: () => parts.random(16).toHex(),
      readInUse: (itemIDs) => readInUse(file, itemIDs),
      readCounted: store.readCounted,
      makeCrafted: (input) => craftFromContent(store.readNewestContent()?.items ?? null, input),
    },
    {
      limits: parts.limits,
      retired: parts.retired,
      clock: parts.clock,
      statNames,
    },
  );

  return { ledger, findAccountID };
}
