import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredUser } from '../../test-utils/read-stored-user';
import { seedRemovedUser } from '../../test-utils/seed-removed-user';
import { seedViewer } from '../../test-utils/seed-viewer';

function setupTest() {
  return createTestAccounts();
}

test('it updates the acting user name and username', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.updateUser({ name: 'Updated Name', username: 'updated_username' });

  expect(result).toStrictEqual({ updatedID: viewer.user.id });

  const row = readStoredUser(ctx.file, viewer.user.id);

  expect(row?.name).toBe('Updated Name');
  expect(row?.username).toBe('updated_username');
});

test('it allows partial updating', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.updateUser({ name: 'Updated Name' });

  expect(result).toStrictEqual({ updatedID: viewer.user.id });

  const row = readStoredUser(ctx.file, viewer.user.id);

  expect(row?.name).toBe('Updated Name');
  expect(row?.username).toBe(viewer.user.username);
});

test('it leaves the record unchanged when no fields are provided', async () => {
  const clock = createFakeClock({ startMs: Date.now() });

  await using ctx = await createTestAccounts({ clock });

  const viewer = await seedViewer(ctx);

  const before = readStoredUser(ctx.file, viewer.user.id);
  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await clock.advance(60_000);

  const result = await client.updateUser({});

  expect(result).toStrictEqual({ updatedID: viewer.user.id });
  expect(readStoredUser(ctx.file, viewer.user.id)).toStrictEqual(before);
});

test('it throws NOT_FOUND when no fields are provided and the user does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  seedRemovedUser(ctx, viewer.user.id);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.updateUser({})).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

test('it throws NOT_FOUND when the acting user no longer exists', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  seedRemovedUser(ctx, viewer.user.id);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.updateUser({ name: 'Updated Name' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it throws CONFLICT with field username when the username is taken', async () => {
  await using ctx = await setupTest();

  await seedViewer(ctx, { user: { username: 'taken_username' } });

  const viewer = await seedViewer(ctx);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.updateUser({ username: 'taken_username' })).rejects.toMatchObject({
    code: 'CONFLICT',
    data: { field: 'username' },
  });
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.updateUser({ name: 'Anonymous' })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
