import { basename, dirname, join } from 'node:path';

export function buildFilePaths(path: string) {
  return {
    // a copy still being checked, which a crash can leave behind
    checking: `${path}.checking`,

    // a checked copy, which the next start puts in place
    restored: `${path}.restored`,
    socket: `${path}.sock`,

    // what belongs to the file that a restore replaces
    leftovers: [`${path}-wal`, `${path}-shm`, join(dirname(path), `.${basename(path)}-litestream`)],
  };
}
