import { parseArgs } from 'node:util';
import type { FileShape } from '@vers/sqlite';
import { readOptionalText } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { rowTypePaths } from '../walls/constants';
import { readRowTypes } from './read-row-types';

export async function runRowTypes(
  args: Array<string>,
  shapes: ReadonlyArray<FileShape>,
): Promise<number> {
  const values = parseArgs({ args, options: { write: { type: 'boolean' } } }).values;
  let exitCode = 0;

  for (const shape of shapes) {
    const rows = await readRowTypes(shape);

    for (const [owner, source] of Object.entries(rows)) {
      const path = rowTypePaths[owner];

      invariant(path !== undefined, `Add a row type path for ${owner}`);

      if (values.write === true) {
        await Bun.write(path, source);
      } else if ((await readOptionalText(path)) !== source) {
        console.error(`Stale ${path}. Run bun run sqlite:rows --write.`);

        exitCode = 1;
      }
    }
  }

  return exitCode;
}
