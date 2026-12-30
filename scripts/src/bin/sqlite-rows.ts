import { parseArgs } from 'node:util';
import { readOptionalText } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { readRowTypes } from '../sqlite/read-row-types';
import { fileShapes, rowTypePaths } from '../walls/constants';

const values = parseArgs({ options: { write: { type: 'boolean' } } }).values;

for (const shape of fileShapes) {
  const rows = await readRowTypes(shape);

  for (const [owner, source] of Object.entries(rows)) {
    const path = rowTypePaths[owner];

    invariant(path !== undefined, `Add a row type path for ${owner}`);

    if (values.write === true) {
      await Bun.write(path, source);
    } else if ((await readOptionalText(path)) !== source) {
      console.error(`Stale ${path}. Run bun run sqlite:rows --write.`);

      process.exitCode = 1;
    }
  }
}
