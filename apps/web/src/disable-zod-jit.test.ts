import './disable-zod-jit';
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import * as z from 'zod';

test('it tells zod to skip its eval probe', () => {
  expect(z.config().jitless).toBe(true);
});

test('it stays in a bundle, though nothing uses an export of it', async () => {
  const entry = join(import.meta.dir, 'bundled-entry.ts');

  const built = await Bun.build({
    entrypoints: [entry],
    files: { [entry]: "import './disable-zod-jit';" },
    external: ['zod'],
  });

  const code = await built.outputs[0]?.text();

  expect(code).toInclude('jitless: true');
});
