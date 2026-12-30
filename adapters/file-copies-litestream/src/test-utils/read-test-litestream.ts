import { existsSync } from 'node:fs';
import { join } from 'node:path';
import invariant from 'tiny-invariant';
import type { Litestream } from '../types';

const root = join(import.meta.dir, '../../../..');

// The real program, with a folder in place of the object store.
export function readTestLitestream(path: string, copies: string): Litestream {
  const binary = join(root, 'tmp/bin/litestream');

  invariant(existsSync(binary), 'Run bun run litestream:install first');

  return {
    binary,
    config: join(import.meta.dir, '../../litestream.yml'),
    env: { PATH: process.env['PATH'], FILE: path, COPIES_URL: `file://${copies}` },
  };
}
