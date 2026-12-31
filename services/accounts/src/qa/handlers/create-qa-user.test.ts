import { expect, test } from 'bun:test';
import type { QAContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import invariant from 'tiny-invariant';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredUser } from '../../test-utils/read-stored-user';
import { readStoredVerifications } from '../../test-utils/read-stored-verifications';
import { seedUser } from '../../test-utils/seed-user';

async function setupTest() {
  const accounts = await createTestAccounts();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts', scope: 'qa:seed' });

  return {
    engine: accounts.engine,
    file: accounts.file,
    qa: buildRPCTestClient<{ readonly qa: QAContract }>(accounts.app, { token: viewer.token }).qa,
    [Symbol.asyncDispose]: accounts.stop,
  };
}

test('it creates a user that signs in with the given password', async () => {
  await using ctx = await setupTest();

  const created = await ctx.qa.createUser({
    email: 'qa-heron@qa.versidle.com',
    name: 'qa-heron',
    password: 'quiet-harbour-41',
    twoFactor: false,
    username: 'qa_heron',
  });

  const stored = readStoredUser(ctx.file, created.id);

  expect(created).toStrictEqual({ id: expect.toBeString(), twoFactor: null });

  expect(stored).toMatchObject({
    email: 'qa-heron@qa.versidle.com',
    name: 'qa-heron',
    username: 'qa_heron',
  });

  await expect(
    Bun.password.verify('quiet-harbour-41', stored?.passwordHash ?? ''),
  ).resolves.toBeTrue();
});

test('it turns two-factor sign-in on with the secret it returns', async () => {
  await using ctx = await setupTest();

  const created = await ctx.qa.createUser({
    email: 'qa-heron@qa.versidle.com',
    name: 'qa-heron',
    password: 'quiet-harbour-41',
    twoFactor: true,
    username: 'qa_heron',
  });

  invariant(created.twoFactor, 'a two-factor user comes back with its secret');

  expect(created.twoFactor.uri).toStartWith('otpauth://totp/');

  expect(
    readStoredVerifications(ctx.file).map((row) => ({
      secret: row.secret,
      target: row.target,
      type: row.type,
    })),
  ).toStrictEqual([{ secret: created.twoFactor.secret, target: created.id, type: '2fa' }]);
});

test('it stores no user when its two-factor secret fails to store', async () => {
  await using ctx = await setupTest();

  const user = {
    email: 'qa-heron@qa.versidle.com',
    name: 'qa-heron',
    password: 'quiet-harbour-41',
    twoFactor: true,
    username: 'qa_heron',
  };

  ctx.engine.all(
    "CREATE TRIGGER refuse_secrets BEFORE INSERT ON accounts_verifications BEGIN SELECT RAISE(ABORT, 'refused'); END",
    [],
  );

  await expect(ctx.qa.createUser(user)).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
  await expect(ctx.qa.getUser({ email: user.email })).resolves.toBeNull();
});

test.each([
  { field: 'email', taken: { email: 'qa-heron@qa.versidle.com' } },
  { field: 'username', taken: { username: 'qa_heron' } },
])('it refuses a $field that another user holds with CONFLICT', async (row) => {
  await using ctx = await setupTest();

  await seedUser(ctx, row.taken);

  await expect(
    ctx.qa.createUser({
      email: 'qa-heron@qa.versidle.com',
      name: 'qa-heron',
      password: 'quiet-harbour-41',
      twoFactor: true,
      username: 'qa_heron',
    }),
  ).rejects.toMatchObject({ code: 'CONFLICT', data: { field: row.field } });
});

test('it refuses an address outside the QA domain', async () => {
  await using ctx = await setupTest();

  await expect(
    ctx.qa.createUser({
      email: 'player@example.com',
      name: 'player',
      password: 'quiet-harbour-41',
      twoFactor: false,
      username: 'player',
    }),
  ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
});
