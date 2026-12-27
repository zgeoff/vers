import { parseArgs } from 'node:util';
import { readOptionalText } from '@zgeoff/std';
import { fileShapes } from '../sqlite/constants';
import { readRowTypes } from '../sqlite/read-row-types';

const values = parseArgs({ options: { write: { type: 'boolean' } } }).values;

for (const [name, shape] of Object.entries(fileShapes)) {
  const rows = await readRowTypes(shape);

  for (const [owner, source] of Object.entries(rows)) {
    const path = `libs/${name}-tables/src/${owner}.generated.ts`;

    if (values.write === true) {
      await Bun.write(path, source);
    } else if ((await readOptionalText(path)) !== source) {
      console.error(`Stale ${path}. Run bun run sqlite:rows --write.`);

      process.exitCode = 1;
    }
  }
}
