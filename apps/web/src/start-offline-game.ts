import { createGameLink, randomBytes, systemClock } from '@vers/link-worker';
import { createTrustingReplay, startLocalGame } from '@vers/local-game';
import { image } from '@vers/local-game/image';
import { playerCalls } from '@vers/local-game/player-calls';
import type { BrowserFiles } from '@vers/sqlite-browser';
import { importRules } from './import-rules';

interface OfflineGameParts {
  readonly files: Pick<BrowserFiles, 'open'>;
  readonly pagePort: MessagePort;
  readonly release: string;
}

export function startOfflineGame(parts: OfflineGameParts) {
  return startLocalGame({
    files: parts.files,
    createLink: (accountID) =>
      createGameLink({
        pagePort: parts.pagePort,
        accountID,
        release: parts.release,
        playerCalls,
      }),
    image,
    replay: createTrustingReplay(importRules),
    random: randomBytes,
    clock: systemClock,
    reportError: (error) => {
      console.error(error);
    },
  });
}
