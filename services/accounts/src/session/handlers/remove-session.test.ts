import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredSession } from '../../test-utils/read-stored-session';
import { seedViewer } from '../../test-utils/seed-viewer';
import { seedSession } from '../test-utils/seed-session';

function setupTest() {
  return createTestAccounts();
}

test('it deletes an owned session', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  const session = seedSession(ctx, { userID: viewer.user.id });
  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.deleteSession({ id: session.id });

  expect(result).toStrictEqual({});
  expect(readStoredSession(ctx.file, session.id)).toBeUndefined();
});

test('it does not delete a session owned by a different user', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);
  const other = await seedViewer(ctx);

  const foreign = seedSession(ctx, { userID: other.user.id });
  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.deleteSession({ id: foreign.id });

  expect(result).toStrictEqual({});
  expect(readStoredSession(ctx.file, foreign.id)).not.toBeUndefined();
});

test('it silently no-ops for a session that does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await seedViewer(ctx);

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.deleteSession({ id: 'does-not-exist' });

  expect(result).toStrictEqual({});
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.deleteSession({ id: 'x' })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
