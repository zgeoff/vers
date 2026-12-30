import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LootKeys } from '@vers/play/contract';
import { saveShape } from '@vers/save-tables';
import { startKeys } from '@vers/service-keys/start-keys';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-test/bun';
import { openSavedAccount } from './open-saved-account';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-saved-account-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const openSave = (name: string) => {
    const opened = openFile(openBunEngine(join(folder, name)), saveShape);

    assert.ok(opened.kind === 'opened');

    onTestFinished(opened.file.close);

    return opened.file;
  };

  const online = Promise.withResolvers<LootKeys>();

  const startOnlineKeys = async (root: Uint8Array) => {
    const service = await startKeys({
      root,
      link: {
        open: (calls) => {
          online.resolve(calls);

          return Promise.resolve({ stop: () => Promise.resolve() });
        },
      },
    });

    onTestFinished(service.stop);

    return online.promise;
  };

  return { openSave, startOnlineKeys };
}

test.each([
  { call: 'readStageKey', subject: 'b'.repeat(64) },
  { call: 'readCraftKey', subject: `${'c'.repeat(64)}:0:blade` },
  { call: 'readNodeKey', subject: '0_0' },
] as const)('it gives the key that the keys service gives through $call', async (row) => {
  const ctx = setupTest();

  const online = await ctx.startOnlineKeys(new Uint8Array(32).fill(7));

  const saved = openSavedAccount(ctx.openSave('save.db'), (byteCount) =>
    new Uint8Array(byteCount).fill(7),
  );

  const expected = await online[row.call]('ada', row.subject);

  await expect(saved[row.call]('ada', row.subject)).resolves.toStrictEqual(expected);
});

test('it keeps the account and its keys after a reopen, with no new random bytes', async () => {
  const ctx = setupTest();
  const file = ctx.openSave('save.db');

  const first = openSavedAccount(file, (byteCount) =>
    crypto.getRandomValues(new Uint8Array(byteCount)),
  );

  const firstKey = await first.readNodeKey('ada', '0_0');

  file.close();

  const next = openSavedAccount(ctx.openSave('save.db'), () => {
    throw new Error('Unexpected random bytes');
  });

  const nextKey = await next.readNodeKey('ada', '0_0');

  expect([next.accountID, nextKey]).toStrictEqual([first.accountID, firstKey]);
});

test('it gives each new save its own account and keys', async () => {
  const ctx = setupTest();

  const one = openSavedAccount(ctx.openSave('one.db'), (byteCount) =>
    crypto.getRandomValues(new Uint8Array(byteCount)),
  );

  const two = openSavedAccount(ctx.openSave('two.db'), (byteCount) =>
    crypto.getRandomValues(new Uint8Array(byteCount)),
  );

  const oneKey = await one.readNodeKey('ada', '0_0');
  const twoKey = await two.readNodeKey('ada', '0_0');

  expect(one.accountID).toMatch(/^[0-9a-f]{32}$/u);
  expect(two.accountID).not.toBe(one.accountID);
  expect(twoKey).not.toStrictEqual(oneKey);
});

test('it gives the account ID and the key readers without the root', () => {
  const ctx = setupTest();

  const saved = openSavedAccount(ctx.openSave('save.db'), (byteCount) =>
    new Uint8Array(byteCount).fill(7),
  );

  expect(saved).toStrictEqual({
    accountID: '07'.repeat(16),
    readStageKey: expect.any(Function),
    readCraftKey: expect.any(Function),
    readNodeKey: expect.any(Function),
  });
});

test('it keeps giving the saved keys after the random source reuses its buffer', async () => {
  const ctx = setupTest();
  const file = ctx.openSave('save.db');

  const buffer = new Uint8Array(32).fill(7);

  const saved = openSavedAccount(file, (byteCount) => buffer.subarray(0, byteCount));

  buffer.fill(0);

  const reopened = openSavedAccount(file, () => buffer);

  const savedKey = await saved.readNodeKey('ada', '0_0');
  const reopenedKey = await reopened.readNodeKey('ada', '0_0');

  expect(savedKey).toStrictEqual(reopenedKey);
});

test.each([0, 16, 31, 33])('it saves nothing when it gets a root of %i bytes', (rootBytes) => {
  const ctx = setupTest();
  const file = ctx.openSave('save.db');

  const sizes = new Map([[32, rootBytes]]);

  expect(() =>
    openSavedAccount(file, (byteCount) => new Uint8Array(sizes.get(byteCount) ?? byteCount)),
  ).toThrow(/constraint failed/u);

  const saved = openSavedAccount(file, (byteCount) => new Uint8Array(byteCount).fill(9));

  expect(saved.accountID).toBe('09'.repeat(16));
});
