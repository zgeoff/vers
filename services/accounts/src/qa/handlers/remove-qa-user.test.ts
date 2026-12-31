import { expect, test } from 'bun:test';
import type { QAContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { seedPendingTransaction } from '../../session/test-utils/seed-pending-transaction';
import { seedSession } from '../../session/test-utils/seed-session';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredGrants } from '../../test-utils/read-stored-grants';
import { readStoredPendingTransaction } from '../../test-utils/read-stored-pending-transaction';
import { readStoredSession } from '../../test-utils/read-stored-session';
import { readStoredUser } from '../../test-utils/read-stored-user';
import { readStoredVerifications } from '../../test-utils/read-stored-verifications';
import { seedGrant } from '../../test-utils/seed-grant';
import { seedUser } from '../../test-utils/seed-user';
import { seedVerification } from '../../verification/test-utils/seed-verification';

async function setupTest() {
  const accounts = await createTestAccounts();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts', scope: 'qa:seed' });

  return {
    file: accounts.file,
    qa: buildRPCTestClient<{ readonly qa: QAContract }>(accounts.app, { token: viewer.token }).qa,
    [Symbol.asyncDispose]: accounts.stop,
  };
}

test('it removes a QA user with everything that names it, and keeps another user', async () => {
  await using ctx = await setupTest();

  const seeded = await seedUser(ctx, { email: 'qa-heron@qa.versidle.com' });
  const other = await seedUser(ctx, { email: 'player@example.com' });

  const session = seedSession(ctx, { userID: seeded.user.id });
  const transaction = seedPendingTransaction(ctx, { sessionID: null, target: seeded.user.id });

  seedGrant(ctx, {
    action: 'change-email',
    expiresAt: new Date(Date.now() + 60_000),
    sessionID: null,
    target: seeded.user.id,
    tokenHash: 'grant-of-the-qa-user',
  });

  seedVerification(ctx, { target: seeded.user.id, type: '2fa' });
  seedVerification(ctx, { target: seeded.user.email, type: 'onboarding' });
  seedVerification(ctx, { target: other.user.id, type: '2fa' });

  const result = await ctx.qa.removeUser({ email: 'qa-heron@qa.versidle.com' });

  expect(result).toStrictEqual({ removed: true });

  expect({
    grants: readStoredGrants(ctx.file),
    other: readStoredUser(ctx.file, other.user.id)?.email,
    session: readStoredSession(ctx.file, session.id),
    transaction: readStoredPendingTransaction(ctx.file, transaction.id),
    user: readStoredUser(ctx.file, seeded.user.id),
    verified: readStoredVerifications(ctx.file).map((row) => row.target),
  }).toStrictEqual({
    grants: [],
    other: 'player@example.com',
    session: undefined,
    transaction: undefined,
    user: undefined,
    verified: [other.user.id],
  });
});

test('it reports that it removed nothing for an address no account holds', async () => {
  await using ctx = await setupTest();

  await expect(ctx.qa.removeUser({ email: 'qa-heron@qa.versidle.com' })).resolves.toStrictEqual({
    removed: false,
  });
});

test('it refuses to remove a player outside the QA domain', async () => {
  await using ctx = await setupTest();

  const player = await seedUser(ctx, { email: 'player@example.com' });

  await expect(ctx.qa.removeUser({ email: 'player@example.com' })).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });

  expect(readStoredUser(ctx.file, player.user.id)).toBeDefined();
});
