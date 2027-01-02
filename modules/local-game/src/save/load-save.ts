import type { SaveLoad } from '@vers/device-contract';
import { StorageError } from '@vers/sqlite';
import { toSettledResult } from '@zgeoff/std';
import { startLocalGame } from '../start-local-game';
import { checkSave } from './check-save';
import { readOwnSchemas } from './read-own-schemas';
import type { SaveFolder, SaveFolders, SavedFile } from './types';
import { unpackSave } from './unpack-save';

type GameParts = Parameters<typeof startLocalGame>[0];

interface LoadParts extends Pick<GameParts, 'clock' | 'image' | 'random' | 'replay'> {
  readonly folders: SaveFolders;
}

// Puts a downloaded save in the place of the one that plays, from the next start. Until the last
// step the current save stays as it was, so a refusal or a crash loses nothing.
export async function loadSave(parts: LoadParts, file: Blob): Promise<SaveLoad> {
  const startedAtMs = parts.clock.now();

  const unpacked = await unpackSave(file);

  if (unpacked.kind === 'refused') {
    return unpacked;
  }

  try {
    const folder = await parts.folders.createEmpty();
    const answer = await fillFolder(parts, folder, { files: unpacked.files, startedAtMs });

    if (answer.kind === 'refused') {
      await toSettledResult(folder.remove());
    }

    return answer;
  } catch (error) {
    return { kind: 'refused', why: pickReason(error) };
  }
}

// the caller waits longer, so a load that it gave up on never takes the save's place
const LOAD_LIMIT_MS = 30_000;

interface Loaded {
  readonly files: ReadonlyArray<SavedFile>;
  readonly startedAtMs: number;
}

async function fillFolder(parts: LoadParts, folder: SaveFolder, loaded: Loaded): Promise<SaveLoad> {
  try {
    const schemas = readOwnSchemas(folder.files);

    for (const file of loaded.files) {
      folder.files.writeBytes(file.name, file.bytes);
    }

    const checked = checkSave(folder.files, { schemas, rulesFile: parts.image.rulesFile });

    if (checked.kind === 'refused') {
      return checked;
    }

    await startOnce(parts, folder);

    folder.close();

    if (parts.clock.now() - loaded.startedAtMs > LOAD_LIMIT_MS) {
      return { kind: 'refused', why: 'cannot-open' };
    }

    await parts.folders.makeCurrent(folder);

    return { kind: 'loaded' };
  } catch (error) {
    return { kind: 'refused', why: pickReason(error) };
  }
}

// The next start has only this save, so it starts here first. A save that can't is refused.
async function startOnce(parts: LoadParts, folder: SaveFolder) {
  const game = await startLocalGame({
    ...parts,
    files: folder.files,
    createLink: () => ({
      open: () => Promise.resolve({ stop: () => Promise.resolve() }),
    }),
    reportError: () => {},
  });

  await game.stop();
}

function pickReason(error: unknown): 'cannot-open' | 'no-room' {
  const isFull =
    error instanceof StorageError ||
    (error instanceof Error && error.name === 'QuotaExceededError');

  return isFull ? 'no-room' : 'cannot-open';
}
