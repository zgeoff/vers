import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openTestFile } from '../test-utils/open-test-file';
import { readStoredUser } from '../test-utils/read-stored-user';
import { writeAccountsFile } from './write-accounts-file';

async function setupTest() {
  const folder = await mkdtemp(join(tmpdir(), 'write-accounts-'));

  onTestFinished(() => rm(folder, { force: true, recursive: true }));

  return { folder, path: join(folder, 'accounts.db') };
}

test('it leaves no file behind when one of the accounts cannot be stored', async () => {
  const ctx = await setupTest();

  const user = {
    created_at_ms: 0,
    email: 'same@example.com',
    id: 'first',
    name: 'First',
    password_hash: null,
    password_reset_token: null,
    password_reset_token_expires_at_ms: null,
    password_version: 0,
    updated_at_ms: 0,
    username: 'first',
  };

  await expect(
    writeAccountsFile(ctx.path, {
      twoFactorSecrets: [],
      users: [user, { ...user, id: 'second', username: 'second' }],
    }),
  ).rejects.toThrow();

  await expect(readdir(ctx.folder)).resolves.toBeEmpty();
});

test('it replaces what a copy that was killed partway left behind', async () => {
  const ctx = await setupTest();

  await Bun.write(`${ctx.path}.copying`, 'half a file');

  await writeAccountsFile(ctx.path, {
    twoFactorSecrets: [],
    users: [
      {
        created_at_ms: 0,
        email: 'player@example.com',
        id: 'player',
        name: 'Player',
        password_hash: null,
        password_reset_token: null,
        password_reset_token_expires_at_ms: null,
        password_version: 0,
        updated_at_ms: 0,
        username: 'player',
      },
    ],
  });

  const file = openTestFile(ctx.path);

  onTestFinished(() => {
    file.close();
  });

  expect(readStoredUser(file, 'player')?.email).toBe('player@example.com');
});
