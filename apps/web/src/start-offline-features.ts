import { createFeaturesLink, createGameCalls, openGamePeer, systemClock } from '@vers/link-worker';
import { startLocalFeatures } from '@vers/local-game/features';
import type { CallsToGame } from '@vers/play/contract';
import type { BrowserFiles } from '@vers/sqlite-browser';

interface OfflineFeaturesParts {
  readonly files: Pick<BrowserFiles, 'open' | 'readBytes'>;
  readonly pagePort: MessagePort;
  readonly gamePort: MessagePort;
  readonly release: string;
}

export async function startOfflineFeatures(parts: OfflineFeaturesParts) {
  const peer = await openGamePeer(parts.gamePort);

  const game = createGameCalls<CallsToGame>(peer, {
    openLedger: true,
    openAvatarLedger: true,
    readCompletion: true,
    readReports: true,
    readAccountID: true,
    readAvatarID: true,
    readItemContent: true,
  });

  return startLocalFeatures({
    files: parts.files,
    link: createFeaturesLink({
      pagePort: parts.pagePort,
      accountID: peer.accountID,
      release: parts.release,
      saveCalls: { readFile: () => Promise.resolve(parts.files.readBytes('features.db')) },
    }),
    game,
    clock: systemClock,
  });
}
