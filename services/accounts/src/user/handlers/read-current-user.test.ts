import { expect, test } from 'bun:test';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { seedRemovedUser } from '../../test-utils/seed-removed-user';
import { seedViewer } from '../../test-utils/seed-viewer';

function setupTest() {
  return createTestAccounts();
}

test('it returns the acting user', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  const client = ctx.createClient(viewer.player).user;

  const result = await client.getCurrentUser({});

  expect(result).toStrictEqual({
    createdAt: viewer.user.createdAt,
    email: viewer.user.email,
    id: viewer.user.id,
    name: viewer.user.name,
    updatedAt: viewer.user.updatedAt,
    username: viewer.user.username,
  });
});

test('it throws UNAUTHORIZED when the acting user no longer exists', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  seedRemovedUser(ctx, viewer.user.id);

  const client = ctx.createClient(viewer.player).user;

  await expect(client.getCurrentUser({})).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const client = ctx.createClient().user;

  await expect(client.getCurrentUser({})).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
