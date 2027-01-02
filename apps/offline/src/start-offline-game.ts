import { createGameLink, randomBytes, systemClock } from '@vers/link-worker';
import { createTrustingReplay, startLocalGame } from '@vers/local-game';
import { image } from '@vers/local-game/image';
import { playerCalls } from '@vers/local-game/player-calls';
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

async function importRules(source: string): Promise<unknown> {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));

  try {
    const rules: unknown = await import(url);

    return rules;
  } finally {
    URL.revokeObjectURL(url);
  }
}
