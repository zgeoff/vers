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

test('it returns an owned session by id', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  const session = seedSession(ctx, { userID: viewer.user.id });
  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const found = await client.getSession({ id: session.id });

  expect(found).toStrictEqual({
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    id: session.id,
    ipAddress: session.ipAddress,
    updatedAt: session.updatedAt,
    userID: viewer.user.id,
    verified: session.verified,
  });
});

test('it returns null when the session belongs to a different user', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);
  const other = await seedViewer(ctx);

  const foreign = seedSession(ctx, { userID: other.user.id });
  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const found = await client.getSession({ id: foreign.id });

  expect(found).toBeNull();
});

test('it returns null for an id that does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const found = await client.getSession({ id: 'does-not-exist' });

  expect(found).toBeNull();
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.getSession({ id: 'x' })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
