import { createGameLink, randomBytes, systemClock } from '@vers/link-worker';
import { openSavedAccount, trustingReplay, yesSigner } from '@vers/local-game';
import { saveShape } from '@vers/local-game/tables';
import { startGame } from '@vers/play';
import { gameShape } from '@vers/play/tables';
import type { BrowserFiles } from '@vers/sqlite-browser';
import { faucets } from './faucets.generated';
import { startFile } from './files/start-file';

interface OfflineGameParts {
  readonly files: Pick<BrowserFiles, 'open'>;
  readonly pagePort: MessagePort;
  readonly release: string;
}

export function startOfflineGame(parts: OfflineGameParts) {
  const file = startFile(parts.files, gameShape);
  const save = startFile(parts.files, saveShape);
  const keys = openSavedAccount(save, randomBytes);

  save.close();

  const link = createGameLink({
    pagePort: parts.pagePort,
    accountID: keys.accountID,
    release: parts.release,
  });

  return startGame({
    link,
    file,
    keys,
    signer: yesSigner,
    replay: trustingReplay,
    random: randomBytes,
    limits: faucets,
    dayLimitMs: null,
    clock: systemClock,

    // nothing leaves this computer, where the game logs each fault
    reportError: () => {},
  });
}
