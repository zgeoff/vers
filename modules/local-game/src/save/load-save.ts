import type { SaveLoad } from '@vers/device-contract';
import type { RulesSource } from '@vers/play/contract';
import { StorageError } from '@vers/sqlite';
import { toSettledResult } from '@zgeoff/std';
import { checkSave } from './check-save';
import type { SaveFolder, SaveFolders, SavedFile } from './types';
import { unpackSave } from './unpack-save';

interface LoadParts {
  readonly folders: SaveFolders;

  // the one that the app was built with
  readonly rulesFile: RulesSource;
}

// Puts a downloaded save in the place of the one that plays, from the next start. Until the last
// step the current save stays as it was, so a refusal or a crash loses nothing.
export async function loadSave(parts: LoadParts, file: Blob): Promise<SaveLoad> {
  const unpacked = await unpackSave(file);

  if (unpacked.kind === 'refused') {
    return unpacked;
  }

  try {
    const folder = await parts.folders.createEmpty();
    const answer = await fillFolder(parts, folder, unpacked.files);

    if (answer.kind === 'refused') {
      await toSettledResult(folder.remove());
    }

    return answer;
  } catch (error) {
    return { kind: 'refused', why: pickReason(error) };
  }
}

async function fillFolder(
  parts: LoadParts,
  folder: SaveFolder,
  files: ReadonlyArray<SavedFile>,
): Promise<SaveLoad> {
  try {
    for (const file of files) {
      folder.files.writeBytes(file.name, file.bytes);
    }

    const checked = checkSave(folder.files, parts.rulesFile);

    folder.close();

    if (checked.kind === 'refused') {
      return checked;
    }

    await parts.folders.makeCurrent(folder);

    return { kind: 'loaded' };
  } catch (error) {
    return { kind: 'refused', why: pickReason(error) };
  }
}

function pickReason(error: unknown): 'cannot-open' | 'no-room' {
  const isFull =
    error instanceof StorageError ||
    (error instanceof Error && error.name === 'QuotaExceededError');

  return isFull ? 'no-room' : 'cannot-open';
}
