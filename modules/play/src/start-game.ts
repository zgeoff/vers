import { openLink, unbuilt } from '@vers/caller';
import type { PlayTables } from '@vers/game-tables/play';
import { createQueries } from '@vers/sqlite';
import { statNames } from '@vers/stats/names';
import type { GameParts, RunningGame } from './types';

export async function startGame(parts: GameParts): Promise<RunningGame> {
  const storage = await import('@vers/ledger');

  const ledger = storage.createLedger(
    parts.file,
    {
      isSigned: parts.signer.isSigned,
      readCraftKey: parts.keys.readCraftKey,
      createGrantID: () => parts.random(16).toHex(),
      readInUse: () => [],
      readCounted: () => null,
      makeCrafted: () => ({ kind: 'does-not-fit' }),
    },
    {
      limits: parts.limits,
      retired: [],
      clock: parts.clock,
      statNames,
    },
  );

  const queries = createQueries<PlayTables>();

  const running = await openLink(
    parts.link,
    {
      players: {
        deliver: unbuilt,
        openAvatar: unbuilt,
        readRecords: unbuilt,
        revealNodes: unbuilt,
        readContent: unbuilt,
        readRulesFile: unbuilt,
        readRewards: unbuilt,
        readGoods: unbuilt,
        createAvatar: unbuilt,
        listAvatars: unbuilt,
        renameAvatar: unbuilt,
        deleteAvatar: unbuilt,
        createSignInNumber: unbuilt,
        takeDevice: unbuilt,
        leaveDevice: unbuilt,
      },
      services: {
        openLedger: (feature) => ({ ...ledger.feature(feature), readPurse: unbuilt }),
        openAvatarLedger: ledger.avatar,
        readCompletion: ledger.readCompletion,
        readAccountID: (avatarID) => {
          const query = queries
            .selectFrom('play_avatars')
            .select('account_id')
            .where('id', '=', avatarID)
            .where('deleted_at_ms', 'is', null);

          const [owner] = parts.file.run((tx) => tx.all(query));

          if (!owner) {
            return Promise.resolve({ kind: 'not-found' });
          }

          return Promise.resolve({ kind: 'found', accountID: owner.account_id });
        },
        readReports: unbuilt,
      },
      tools: {
        holds: { list: unbuilt, retry: unbuilt },
        content: { readLive: unbuilt, readContent: unbuilt, publishContent: unbuilt },
        addVersion: unbuilt,
      },
    },
    parts.file,
  );

  return { ...running, addVersion: unbuilt };
}
