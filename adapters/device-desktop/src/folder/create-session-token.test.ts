import { expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { createTempDir } from '@zgeoff/testing/fs';
import { createSessionToken } from './create-session-token';

type Keychain = Parameters<typeof createSessionToken>[0]['keychain'];

function setupTest() {
  const folder = createTempDir('vers-token').path;

  const kept = new Map<string, string>();

  const removeEntry: Keychain['delete'] = (entry) => Promise.resolve(kept.delete(entry.name));

  const keychain: Keychain = {
    get: (entry) => Promise.resolve(kept.get(entry.name) ?? null),
    set: (entry) => {
      kept.set(entry.name, entry.value);

      return Promise.resolve();
    },
    delete: removeEntry,
  };

  const refuseEntry = () => Promise.reject(new Error(`no keychain runs beside ${folder}`));

  return {
    kept,
    folder,
    start: () => createSessionToken({ folder, keychain, site: 'https://vers.test' }),
    startWithoutKeychain: () =>
      createSessionToken({
        folder,
        keychain: { get: refuseEntry, set: refuseEntry, delete: refuseEntry },
        site: 'https://vers.test',
      }),
  };
}

test('it keeps the token in the keychain alone, for its own site', async () => {
  const ctx = setupTest();

  await ctx.start().write('token');

  const next = await ctx.start().read();

  expect({ next, kept: [...ctx.kept], files: readdirSync(ctx.folder) }).toStrictEqual({
    next: 'token',
    kept: [['https://vers.test', 'token']],
    files: [],
  });
});

test('it keeps the token in a file where no keychain runs', async () => {
  const ctx = setupTest();

  await ctx.startWithoutKeychain().write('token');

  const next = await ctx.startWithoutKeychain().read();

  expect(next).toBe('token');
});

test('it moves the token out of the file once a keychain runs', async () => {
  const ctx = setupTest();

  await ctx.startWithoutKeychain().write('old');
  await ctx.start().write('new');

  const next = await ctx.start().read();

  expect([next, readdirSync(ctx.folder)]).toStrictEqual(['new', []]);
});

test('it reads the older token until the keychain has the newer one', async () => {
  const ctx = setupTest();
  const token = ctx.start();

  await token.write('old');

  const writing = token.write('new');

  const meanwhile = await token.read();

  await writing;

  const after = await token.read();

  expect([meanwhile, after]).toStrictEqual(['old', 'new']);
});

test('it forgets the token everywhere', async () => {
  const ctx = setupTest();

  await ctx.start().write('token');
  await ctx.start().write(null);
  await ctx.startWithoutKeychain().write('another');
  await ctx.startWithoutKeychain().write(null);

  const left = await ctx.start().read();

  expect([left, ctx.kept.size, readdirSync(ctx.folder)]).toStrictEqual([null, 0, []]);
});

test('it reads nothing where no keychain runs and no file is there', async () => {
  const ctx = setupTest();

  const token = await ctx.startWithoutKeychain().read();

  expect(token).toBeNull();
});
