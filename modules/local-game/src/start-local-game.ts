import { startGame } from '@vers/play';
import type { GameParts } from '@vers/play/contract';
import { gameShape } from '@vers/play/tables';
import { faucets } from './faucets.generated';
import { startFile } from './files/start-file';
import { openSavedAccount } from './open-saved-account';
import { saveShape } from './tables';
import { trustingReplay } from './trusting-replay';
import type { Files } from './types';
import { yesSigner } from './yes-signer';

interface LocalGameParts extends Pick<GameParts, 'clock' | 'random'> {
  readonly files: Files;

  // the link serves the save's one account, which only the save names
  readonly createLink: (accountID: string) => GameParts['link'];
}

export function startLocalGame(parts: LocalGameParts) {
  const file = startFile(parts.files, gameShape);
  const save = startFile(parts.files, saveShape);
  const keys = openSavedAccount(save, parts.random);

  save.close();

  return startGame({
    link: parts.createLink(keys.accountID),
    file,
    keys,
    signer: yesSigner,
    replay: trustingReplay,
    random: parts.random,
    limits: faucets,
    dayLimitMs: null,
    clock: parts.clock,

    // nothing leaves this computer, where the game logs each fault
    reportError: () => {},
  });
}
