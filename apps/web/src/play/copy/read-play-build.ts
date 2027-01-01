import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { PlayBuild } from './types';

// Lists what the page's build wrote, for the service worker to save as one set.
export function readPlayBuild(folder: string): PlayBuild {
  const pageHash = createHash('sha256')
    .update(readFileSync(join(folder, 'play.html')))
    .digest('hex');

  // a source map goes to the error tracker alone
  const files = readdirSync(join(folder, 'assets'))
    .filter((name) => !name.endsWith('.map'))
    .toSorted()
    .map((name) => `/play/assets/${name}`);

  const id = createHash('sha256')
    .update([pageHash, ...files].join('\n'))
    .digest('hex')
    .slice(0, 16);

  return { id, pageHash, files };
}
