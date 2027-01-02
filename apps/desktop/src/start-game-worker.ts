import { dirname } from 'node:path';
import { createFolderSavedName } from '@vers/device-desktop';
import { createGameLink, randomBytes, systemClock } from '@vers/link-worker';
import { createTrustingReplay, startLocalGame } from '@vers/local-game';
import { image } from '@vers/local-game/image';
import { playerCalls } from '@vers/local-game/player-calls';
import { createSaveCalls } from '@vers/local-game/save';
import { importRules } from '@vers/scripts/import-rules';
import { createDiskSaveFolders, openSaveFolder } from '@vers/sqlite-bun';
import { OFFLINE_RELEASE } from './offline/constants';
import { readWorkerStart } from './offline/read-worker-start';

const start = await readWorkerStart();

const [pagePort] = start.ports;

if (!pagePort) {
  throw new Error('Missing port');
}

const files = openSaveFolder(start.folder).files;
const root = dirname(start.folder);
const savedName = createFolderSavedName(root);

const shared = {
  image,
  replay: createTrustingReplay(importRules),
  random: randomBytes,
  clock: systemClock,
};

const saveCalls = createSaveCalls({
  ...shared,
  files,
  folders: createDiskSaveFolders({ root, writeName: savedName.write }),
});

await startLocalGame({
  ...shared,
  files,
  createLink: (accountID) =>
    createGameLink({ pagePort, accountID, release: OFFLINE_RELEASE, playerCalls, saveCalls }),
  reportError: (error) => {
    console.error(error);
  },
});
