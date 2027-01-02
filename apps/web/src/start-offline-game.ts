import { createGameLink, randomBytes, systemClock } from '@vers/link-worker';
import { createTrustingReplay, startLocalGame } from '@vers/local-game';
import { image } from '@vers/local-game/image';
import { playerCalls } from '@vers/local-game/player-calls';
import { createSaveCalls } from '@vers/local-game/save';
import type { SaveFolders } from '@vers/local-game/save';
import type { BrowserFiles } from '@vers/sqlite-browser';
import { importRules } from './import-rules';

interface OfflineGameParts {
  readonly files: Pick<BrowserFiles, 'open' | 'readBytes'>;
  readonly folders: SaveFolders;
  readonly pagePort: MessagePort;
  readonly release: string;
}

export function startOfflineGame(parts: OfflineGameParts) {
  const shared = {
    image,
    replay: createTrustingReplay(importRules),
    random: randomBytes,
    clock: systemClock,
  };

  return startLocalGame({
    ...shared,
    files: parts.files,
    createLink: (accountID) =>
      createGameLink({
        pagePort: parts.pagePort,
        accountID,
        release: parts.release,
        playerCalls,
        saveCalls: createSaveCalls({ ...shared, files: parts.files, folders: parts.folders }),
      }),
    reportError: (error) => {
      console.error(error);
    },
  });
}
