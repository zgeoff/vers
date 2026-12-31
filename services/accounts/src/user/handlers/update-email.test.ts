import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredUser } from '../../test-utils/read-stored-user';
import { readStoredVerifications } from '../../test-utils/read-stored-verifications';
import { seedRemovedUser } from '../../test-utils/seed-removed-user';
import { seedViewer } from '../../test-utils/seed-viewer';
import { seedVerification } from '../../verification/test-utils/seed-verification';

function setupTest() {
  return createTestAccounts();
}

test('it updates the acting user email', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.updateEmail({ email: 'updated@test.com' });

  expect(result).toStrictEqual({ updatedID: viewer.user.id });
  expect(readStoredUser(ctx.file, viewer.user.id)?.email).toBe('updated@test.com');
});

test('it repoints an in-progress 2fa verification to the new email', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx, { user: { email: 'current@test.com' } });

  const verification = seedVerification(ctx, {
    target: 'current@test.com',
    type: '2fa',
  });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await client.updateEmail({ email: 'updated@test.com' });

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === verification.id);

  expect(row?.target).toBe('updated@test.com');
});

test('it repoints an in-progress 2fa-setup verification to the new email', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx, { user: { email: 'current@test.com' } });

  const verification = seedVerification(ctx, {
    target: 'current@test.com',
    type: '2fa-setup',
  });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await client.updateEmail({ email: 'updated@test.com' });

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === verification.id);

  expect(row?.target).toBe('updated@test.com');
});

test('it throws NOT_FOUND when the acting user no longer exists', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  seedRemovedUser(ctx, viewer.user.id);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.updateEmail({ email: 'updated@test.com' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it throws CONFLICT with field email when the email is taken', async () => {
  await using ctx = await setupTest();

  await seedViewer(ctx, { user: { email: 'taken@test.com' } });

  const viewer = await seedViewer(ctx);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.updateEmail({ email: 'taken@test.com' })).rejects.toMatchObject({
    code: 'CONFLICT',
    data: { field: 'email' },
  });
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.updateEmail({ email: 'anonymous@test.com' })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
