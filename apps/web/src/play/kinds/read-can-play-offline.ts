import { toSettledResult } from '@zgeoff/std';

interface FileStorage {
  readonly getDirectory?: () => Promise<unknown>;
}

// Whether this browser has room for an offline game's files. A page without HTTPS has no storage
// manager, and a private window can refuse the files.
export async function readCanPlayOffline(storage: FileStorage | undefined): Promise<boolean> {
  if (storage?.getDirectory === undefined) {
    return false;
  }

  const folder = await toSettledResult(storage.getDirectory());

  return folder.status === 'fulfilled';
}
