import { join } from 'node:path';
import { createWakes } from '@vers/desktop/create-wakes';
import { startOfflinePlay } from '@vers/desktop/start-offline-play';
import { importRules } from '@vers/scripts/import-rules';
import { openBunEngine } from '@vers/sqlite-bun';
import { systemClock } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';

// Opens the completely offline play in the files of a desktop app, with a clock that is behind by
// awayMs. The save stays locked until this process ends.
export async function openFolderPlay(folder: string, awayMs: number) {
  const running = await startOfflinePlay({
    clock: { ...systemClock, now: () => systemClock.now() - awayMs },
    folder: join(folder, 'offline'),
    importRules,
    openEngine: openBunEngine,
    wakes: createWakes(),
    writeTrouble: () => {},
    recordFault: (fault) => {
      console.error(fault);
    },
  });

  const play = await running.play;

  const calls = play.openPage().calls;

  const accountID = await waitFor(async () => {
    const unsent = await calls.readUnsent();

    invariant(unsent.accountID !== null, 'The save has no account yet');

    return unsent.accountID;
  });

  return {
    accountID,
    calls,
    server: play.server,
    stop: play.stop,
    chooseAvatar: (avatarID: string) =>
      waitFor(async () => {
        const chosen = await calls.chooseAvatar({ avatarID });

        invariant(chosen.kind === 'chosen', JSON.stringify(chosen));
      }),
  };
}
