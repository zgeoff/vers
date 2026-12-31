import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { seedViewer } from '../../test-utils/seed-viewer';
import { seedSession } from '../test-utils/seed-session';

function setupTest() {
  return createTestAccounts();
}

test('it only returns sessions belonging to the acting user', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);
  const other = await seedViewer(ctx);

  const owned = seedSession(ctx, { userID: viewer.user.id });

  seedSession(ctx, { userID: other.user.id });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const found = await client.getSessions({});

  expect(found).toStrictEqual([
    {
      createdAt: owned.createdAt,
      expiresAt: owned.expiresAt,
      id: owned.id,
      ipAddress: owned.ipAddress,
      updatedAt: owned.updatedAt,
      userID: viewer.user.id,
      verified: owned.verified,
    },
  ]);
});

test('it returns an empty array when the acting user has no sessions', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const found = await client.getSessions({});

  expect(found).toBeEmpty();
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.getSessions({})).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
