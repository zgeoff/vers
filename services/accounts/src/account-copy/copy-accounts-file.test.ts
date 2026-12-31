import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AccountsContract } from '@vers/accounts-contract';
import { createDB } from '@vers/db';
import {
  createAnonymousViewer,
  createDatabaseFromTemplate,
  createTestUser,
} from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../test-utils/create-test-accounts';
import { openTestFile } from '../test-utils/open-test-file';
import { readStoredUser } from '../test-utils/read-stored-user';
import { readStoredVerifications } from '../test-utils/read-stored-verifications';
import { seedUser } from '../test-utils/seed-user';
import { copyAccountsFile } from './copy-accounts-file';
import { seedPostgresVerification } from './test-utils/seed-postgres-verification';

async function setupTest() {
  const databaseURL = await createDatabaseFromTemplate();

  const db = createDB({ databaseURL, resumeDetection: false });

  onTestFinished(() => db.destroy());

  const folder = await mkdtemp(join(tmpdir(), 'account-copy-'));

  onTestFinished(() => rm(folder, { force: true, recursive: true }));

  return { databaseURL, db, folder, path: join(folder, 'accounts.db') };
}

test('it copies every account with its password, its times and its two-factor secret', async () => {
  const ctx = await setupTest();
  const first = await createTestUser(ctx.db, { passwordVersion: 4 });
  const second = await createTestUser(ctx.db, { password: null });

  const secret = await seedPostgresVerification(ctx.db, {
    lastVerifiedAt: new Date('2026-12-01T10:00:00.123Z'),
    lastVerifiedCode: '654321',
    target: first.user.email,
    type: '2fa',
  });

  const copy = await copyAccountsFile({ databaseURL: ctx.databaseURL, path: ctx.path });

  const file = openTestFile(ctx.path);

  onTestFinished(() => {
    file.close();
  });

  expect(copy).toStrictEqual({ kind: 'copied', twoFactorSecrets: 1, users: 2 });

  // the seed is the one column that stays behind
  expect({ ...readStoredUser(file, first.user.id), seed: first.user.seed }).toStrictEqual(
    first.user,
  );

  expect({ ...readStoredUser(file, second.user.id), seed: second.user.seed }).toStrictEqual(
    second.user,
  );

  expect(readStoredVerifications(file)).toStrictEqual([secret]);
});

test('it leaves reset links and unfinished sign-ups behind', async () => {
  const ctx = await setupTest();

  const created = await createTestUser(ctx.db, {
    passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
    resetToken: 'sent-before-the-copy',
  });

  await seedPostgresVerification(ctx.db, { target: 'new@example.com', type: 'onboarding' });
  await seedPostgresVerification(ctx.db, { target: created.user.email, type: '2fa-setup' });
  await copyAccountsFile({ databaseURL: ctx.databaseURL, path: ctx.path });

  const file = openTestFile(ctx.path);

  onTestFinished(() => {
    file.close();
  });

  expect(readStoredUser(file, created.user.id)).toMatchObject({
    passwordResetToken: null,
    passwordResetTokenExpiresAt: null,
  });

  expect(readStoredVerifications(file)).toBeEmpty();
});

test('it lets a copied account sign in with the password it had', async () => {
  const ctx = await setupTest();

  const created = await createTestUser(ctx.db, {
    password: 'kept-password',
    passwordAlgorithm: 'bcrypt',
  });

  await copyAccountsFile({ databaseURL: ctx.databaseURL, path: ctx.path });

  await using accounts = await createTestAccounts({ path: ctx.path });

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(accounts.app, { token: viewer.token });

  const verified = await client.user.verifyPassword({
    email: created.user.email,
    password: 'kept-password',
  });

  expect(verified).toStrictEqual({ passwordVersion: 0, success: true, userID: created.user.id });
});

test('it changes nothing when the file is already there', async () => {
  const ctx = await setupTest();

  await createTestUser(ctx.db);

  const kept = openTestFile(ctx.path);

  const seeded = await seedUser({ file: kept });

  kept.close();

  const copy = await copyAccountsFile({ databaseURL: ctx.databaseURL, path: ctx.path });

  const file = openTestFile(ctx.path);

  onTestFinished(() => {
    file.close();
  });

  expect(copy).toStrictEqual({ kind: 'file-exists' });
  expect(readStoredUser(file, seeded.user.id)).toStrictEqual(seeded.user);
});

test('it makes no file when it has no database to read', async () => {
  const ctx = await setupTest();
  const copy = await copyAccountsFile({ databaseURL: undefined, path: ctx.path });

  expect(copy).toStrictEqual({ kind: 'no-database' });

  await expect(readdir(ctx.folder)).resolves.toBeEmpty();
});

test('it makes no file when it cannot read the database', async () => {
  const ctx = await setupTest();

  await expect(
    copyAccountsFile({ databaseURL: `${ctx.databaseURL}_missing`, path: ctx.path }),
  ).rejects.toThrow();

  await expect(readdir(ctx.folder)).resolves.toBeEmpty();
});
