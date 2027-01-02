import { startGame } from '@vers/play';
import type { ContentInput, RunningGame } from '@vers/play';
import type { AddVersion, GameParts } from '@vers/play/contract';
import { gameShape } from '@vers/play/tables';
import { faucets, retired } from './faucets.generated';
import { startFile } from './files/start-file';
import { openSavedAccount } from './open-saved-account';
import { saveShape } from './tables';
import type { Files } from './types';
import { yesSigner } from './yes-signer';

interface LocalGameParts extends Pick<GameParts, 'clock' | 'random' | 'replay' | 'reportError'> {
  readonly files: Files;

  // the rules and the content that the app was built with
  readonly image: {
    readonly rulesFile: NonNullable<Parameters<AddVersion>[0]['rulesFile']>;
    readonly content: ContentInput['document'];
  };

  // the link serves the save's one account, which only the save names
  readonly createLink: (accountID: string) => GameParts['link'];
}

export async function startLocalGame(parts: LocalGameParts) {
  const file = startFile(parts.files, gameShape);
  const save = startFile(parts.files, saveShape);
  const keys = openSavedAccount(save, parts.random);

  save.close();

  const game = await startGame({
    link: parts.createLink(keys.accountID),
    file,
    keys,
    signer: yesSigner,
    replay: parts.replay,
    random: parts.random,
    limits: faucets,
    retired,
    dayLimitMs: null,
    clock: parts.clock,
    reportError: parts.reportError,
  });

  try {
    await addImage(game, parts.image);
  } catch (error) {
    // it already answers the page, and without these rules nothing can be played on it
    await game.stop();

    throw error;
  }

  return game;
}

async function addImage(game: RunningGame, built: LocalGameParts['image']) {
  const image = {
    rulesFile: built.rulesFile,
    content: { kind: 'released', document: built.content },
  } as const;

  const first = await game.addFirstVersion({ ...image, checkedAgainst: null });

  if (!first) {
    const live = await game.content.readLive();

    await game.addVersion({ ...image, checkedAgainst: live.number });
  }
}
