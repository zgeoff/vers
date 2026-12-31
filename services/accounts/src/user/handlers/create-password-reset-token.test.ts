import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import invariant from 'tiny-invariant';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredUser } from '../../test-utils/read-stored-user';
import { seedUser } from '../../test-utils/seed-user';

function setupTest() {
  return createTestAccounts();
}

test('it creates a password reset token for an existing user', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.createPasswordResetToken({ id: created.user.id });

  expect(result).toStrictEqual({ resetToken: expect.toBeString() });

  const row = readStoredUser(ctx.file, created.user.id);

  expect(row?.passwordResetTokenExpiresAt).toBeAfter(new Date());
  expect(row?.passwordResetTokenExpiresAt).toBeBefore(new Date(Date.now() + 11 * 60 * 1000));
});

test('it stores only a hash of the reset token at rest', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.createPasswordResetToken({ id: created.user.id });

  const row = readStoredUser(ctx.file, created.user.id);

  invariant(row, 'the seeded user is still stored');

  expect(row.passwordResetToken).not.toBe(result.resetToken);
  expect(row.passwordResetToken).toBe(createHash('sha256').update(result.resetToken).digest('hex'));
});

test('it replaces the previous reset token when called again', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const first = await client.createPasswordResetToken({ id: created.user.id });
  const second = await client.createPasswordResetToken({ id: created.user.id });

  expect(first.resetToken).not.toBe(second.resetToken);

  expect(readStoredUser(ctx.file, created.user.id)?.passwordResetToken).toBe(
    createHash('sha256').update(second.resetToken).digest('hex'),
  );
});

test('it throws NOT_FOUND when the user does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.createPasswordResetToken({ id: 'nonexistent-id' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it throws PASSWORD_NOT_SET for a user without a password', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx, { password: null });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.createPasswordResetToken({ id: created.user.id })).rejects.toMatchObject({
    code: 'PASSWORD_NOT_SET',
  });
});
