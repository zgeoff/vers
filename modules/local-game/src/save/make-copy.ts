import type { GameParts } from '@vers/play/contract';
import { finishCopy } from '@vers/play/copy';
import { gameShape } from '@vers/play/tables';
import { openFile } from '@vers/sqlite';
import { toSettledResult } from '@zgeoff/std';
import { faucets, retired } from '../faucets.generated';
import { startFile } from '../files/start-file';
import { openSavedAccount } from '../open-saved-account';
import { saveShape } from '../tables';
import { yesSigner } from '../yes-signer';
import { SAVED_NAMES } from './constants';
import { packSave } from './pack-save';
import type { SaveFolder, SaveFolders, SavedFile } from './types';

interface CopyParts extends Pick<GameParts, 'clock' | 'random' | 'replay'> {
  readonly folders: Pick<SaveFolders, 'createEmpty'>;
}

// Makes the file that a player downloads, from the bytes of a save that plays on. Every fight that
// was stored is paid in it, and every avatar is idle.
export async function makeCopy(parts: CopyParts, live: ReadonlyArray<SavedFile>): Promise<Blob> {
  const folder = await parts.folders.createEmpty();

  try {
    return await fillCopy(parts, folder, live);
  } finally {
    // the next start removes what a failure leaves here
    await toSettledResult(folder.remove());
  }
}

async function fillCopy(parts: CopyParts, folder: SaveFolder, live: ReadonlyArray<SavedFile>) {
  const files = folder.files;

  for (const file of live) {
    files.writeBytes(file.name, file.bytes);
  }

  const save = startFile(files, saveShape);
  const keys = openSavedAccount(save, parts.random);

  save.close();

  const engine = files.open(gameShape.name);
  const game = openFile(engine, gameShape);

  if (game.kind !== 'opened') {
    throw new Error(game.kind);
  }

  await finishCopy({
    file: game.file,
    keys,
    signer: yesSigner,
    replay: parts.replay,
    random: parts.random,
    limits: faucets,
    retired,
    clock: parts.clock,
  });

  // what was removed stays in the file's free pages until then
  engine.all('VACUUM', []);

  return packSave(
    SAVED_NAMES.map((name) => ({ name, bytes: Uint8Array.from(files.readBytes(name)) })),
  );
}
