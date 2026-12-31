import { expect, onTestFinished, test } from 'bun:test';
import { openFile, openRestoredFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { seedPendingTransaction } from '../session/test-utils/seed-pending-transaction';
import { seedSession } from '../session/test-utils/seed-session';
import { readStoredGrants } from '../test-utils/read-stored-grants';
import { readStoredPendingTransaction } from '../test-utils/read-stored-pending-transaction';
import { readStoredSession } from '../test-utils/read-stored-session';
import { readStoredUser } from '../test-utils/read-stored-user';
import { readStoredVerifications } from '../test-utils/read-stored-verifications';
import { seedGrant } from '../test-utils/seed-grant';
import { seedUser } from '../test-utils/seed-user';
import { seedVerification } from '../verification/test-utils/seed-verification';
import { accountsShape } from './index';
import { queries } from './queries';

function setupTest() {
  const engine = openBunEngine(':memory:');

  onTestFinished(() => {
    engine.close();
  });

  const opened = openFile(engine, accountsShape);

  invariant(opened.kind === 'opened', 'a new file opens');

  return { engine, file: opened.file };
}

test('it keeps the accounts and their two-factor secrets through a restore', async () => {
  const ctx = setupTest();

  const seeded = await seedUser(ctx, {
    passwordResetTokenExpiresAt: new Date(60_000),
    passwordVersion: 3,
    resetToken: 'sent-before-the-restore',
  });

  const secret = seedVerification(ctx, {
    lastVerifiedAt: new Date(30_000),
    lastVerifiedCode: '123456',
    target: seeded.user.email,
    type: '2fa',
  });

  seedVerification(ctx, { type: 'onboarding' });

  const restored = openRestoredFile(ctx.engine, accountsShape, { copiedAtMs: 1000, lostMs: 0 });

  invariant(restored.kind === 'opened', 'the restored file opens');

  expect(readStoredUser(restored.file, seeded.user.id)).toStrictEqual({
    ...seeded.user,
    passwordResetToken: null,
    passwordResetTokenExpiresAt: null,
  });

  expect(readStoredVerifications(restored.file)).toStrictEqual([secret]);
});

test('it refuses a second verified session for one player', async () => {
  const ctx = setupTest();

  const seeded = await seedUser(ctx);

  seedSession(ctx, { userID: seeded.user.id, verified: true });

  expect(() => seedSession(ctx, { userID: seeded.user.id, verified: true })).toThrow();
});

test('it refuses a verified session with no refresh token', async () => {
  const ctx = setupTest();

  const seeded = await seedUser(ctx);

  expect(() =>
    seedSession(ctx, { refreshToken: null, userID: seeded.user.id, verified: true }),
  ).toThrow();
});

test('it ends every session,step-up and stored email in a restore', async () => {
  const ctx = setupTest();

  const seeded = await seedUser(ctx);

  const session = seedSession(ctx, { userID: seeded.user.id, verified: true });
  const transaction = seedPendingTransaction(ctx, { sessionID: session.id });

  seedGrant(ctx, {
    action: 'ChangeEmail',
    expiresAt: new Date(Date.now() + 60_000),
    sessionID: null,
    target: seeded.user.id,
    tokenHash: 'a-grant',
  });

  ctx.file.run((tx) => {
    tx.all(
      queries.insertInto('accounts_emails').values({
        created_at_ms: 0,
        due_at_ms: 0,
        failures: 0,
        id: 'an-email',
        name: 'send-welcome',
        payload_json: '{}',
      }),
    );
  });

  const restored = openRestoredFile(ctx.engine, accountsShape, { copiedAtMs: 1000, lostMs: 0 });

  invariant(restored.kind === 'opened', 'the restored file opens');

  expect(readStoredSession(restored.file, session.id)).toBeUndefined();
  expect(readStoredPendingTransaction(restored.file, transaction.id)).toBeUndefined();
  expect(readStoredGrants(restored.file)).toBeEmpty();
  expect(restored.file.read(queries.selectFrom('accounts_emails').select('id'))).toBeEmpty();
});
