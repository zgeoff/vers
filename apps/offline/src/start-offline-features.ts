import { startFeatures } from '@vers/feature';
import { featuresShape } from '@vers/feature/tables';
import { createFeaturesLink, createGameCalls, openGamePeer, systemClock } from '@vers/link-worker';
import type { CallsToGame } from '@vers/play/contract';
import type { BrowserFiles } from '@vers/sqlite-browser';
import { soloFeatures } from './features.generated';
import { startFile } from './files/start-file';

interface OfflineFeaturesParts {
  readonly files: Pick<BrowserFiles, 'open'>;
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
  });

  const file = startFile(parts.files, featuresShape);

  const link = createFeaturesLink({
    pagePort: parts.pagePort,
    accountID: peer.accountID,
    release: parts.release,
  });

  return startFeatures({
    link,
    file,
    game,
    features: soloFeatures,
    clock: systemClock,

    // nothing leaves this computer, where the features log each fault
    reportError: () => {},
  });
}
