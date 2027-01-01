import { createGameLink, randomBytes, systemClock } from '@vers/link-worker';
import { startLocalGame } from '@vers/local-game';
import type { BrowserFiles } from '@vers/sqlite-browser';

interface OfflineGameParts {
  readonly files: Pick<BrowserFiles, 'open'>;
  readonly pagePort: MessagePort;
  readonly release: string;
}

export function startOfflineGame(parts: OfflineGameParts) {
  return startLocalGame({
    files: parts.files,
    createLink: (accountID) =>
      createGameLink({ pagePort: parts.pagePort, accountID, release: parts.release }),
    random: randomBytes,
    clock: systemClock,
  });
}
