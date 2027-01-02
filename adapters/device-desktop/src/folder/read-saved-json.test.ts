import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { z } from 'zod';
import { readSavedJSON } from './read-saved-json';

function setupTest() {
  return { path: join(createTempDir('vers-json').path, 'saved.json') };
}

test('it reads what was saved', () => {
  const ctx = setupTest();

  writeFileSync(ctx.path, '{"volume":3}');

  const schema = z.object({ volume: z.int() });

  expect(readSavedJSON(ctx.path, schema)).toStrictEqual({ volume: 3 });
});

test('it returns null when nothing was saved', () => {
  const ctx = setupTest();

  expect(readSavedJSON(ctx.path, z.string())).toBeNull();
});

test.each(['{"volume":', '"another shape"'])(
  'it throws for a file that it cannot read: %s',
  (text) => {
    const ctx = setupTest();

    writeFileSync(ctx.path, text);

    expect(() => readSavedJSON(ctx.path, z.object({ volume: z.int() }))).toThrow();
  },
);
