import { join } from 'node:path';
import { createWakes } from '@vers/desktop/create-wakes';
import { startOfflinePlay } from '@vers/desktop/start-offline-play';
import { createFolderSettings } from '@vers/device-desktop';
import { writePlayKind } from '@vers/game-client/kinds';
import { importRules } from '@vers/scripts/import-rules';
import { openBunEngine } from '@vers/sqlite-bun';
import { systemClock } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';

// Writes the files of a desktop app whose completely offline avatar went out to fight half an hour
// ago. The app plays that time as it opens, and the avatar comes back with items. The save stays
// locked until this process ends.
const AWAY_MS = 30 * 60_000;
const [folder] = process.argv.slice(2);

invariant(folder !== undefined, "Pass the folder of the app's files");

const running = await startOfflinePlay({
  clock: { ...systemClock, now: () => systemClock.now() - AWAY_MS },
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

const created = await play.server.createAvatar({
  accountID,
  input: { name: 'Sage', way: 'trade', requestID: 'first' },
});

invariant(created.kind === 'answered' && created.value.kind === 'created', JSON.stringify(created));

const avatarID = created.value.avatar.avatarID;

await waitFor(async () => {
  const chosen = await calls.chooseAvatar({ avatarID });

  invariant(chosen.kind === 'chosen', JSON.stringify(chosen));
});

const started = await calls.startStage({
  avatarID,
  run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
  leavesStageID: null,
});

invariant(started.kind === 'written', JSON.stringify(started));

await play.stop();

// the page opens with this avatar
const settings = createFolderSettings(folder);

writePlayKind({ setItem: settings.write }, 'offline');

settings.write('vers-play-offline-avatar', avatarID);
process.exit(0);
