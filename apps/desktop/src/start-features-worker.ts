import { createFeaturesLink, createGameCalls, openGamePeer, systemClock } from '@vers/link-worker';
import { startLocalFeatures } from '@vers/local-game/features';
import type { CallsToGame } from '@vers/play/contract';
import { openSaveFolder } from '@vers/sqlite-bun';
import { OFFLINE_RELEASE } from './offline/constants';
import { readWorkerStart } from './offline/read-worker-start';

const start = await readWorkerStart();

const [pagePort, gamePort] = start.ports;

if (!pagePort || !gamePort) {
  throw new Error('Missing port');
}

const files = openSaveFolder(start.folder).files;

const peer = await openGamePeer(gamePort);

await startLocalFeatures({
  files,
  link: createFeaturesLink({
    pagePort,
    accountID: peer.accountID,
    release: OFFLINE_RELEASE,
    saveCalls: { readFile: () => Promise.resolve(files.readBytes('features.db')) },
  }),
  game: createGameCalls<CallsToGame>(peer, {
    openLedger: true,
    openAvatarLedger: true,
    readCompletion: true,
    readReports: true,
    readAccountID: true,
    readAvatarID: true,
    readItemContent: true,
  }),
  clock: systemClock,
});
