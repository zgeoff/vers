import { gameShape } from '@vers/game-tables';
import { openSavedAccount } from '@vers/keys-saved';
import { createGameLink, randomBytes, systemClock } from '@vers/link-worker';
import { startGame } from '@vers/play';
import { trustingReplay } from '@vers/replay-trusting';
import { saveShape } from '@vers/save-tables';
import { yesSigner } from '@vers/signer-yes';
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
  });
}
