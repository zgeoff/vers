import { expect, test } from 'bun:test';
import type { QAContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../test-utils/create-test-accounts';
import { readStoredUser } from '../test-utils/read-stored-user';
import { seedUser } from '../test-utils/seed-user';

async function setupTest() {
  const accounts = await createTestAccounts();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  return {
    file: accounts.file,
    unscoped: buildRPCTestClient<{ readonly qa: QAContract }>(accounts.app, {
      token: viewer.token,
    }).qa,
    [Symbol.asyncDispose]: accounts.stop,
  };
}

test('it refuses to create a QA user for a token without the QA seeding scope', async () => {
  await using ctx = await setupTest();

  await expect(
    ctx.unscoped.createUser({
      email: 'qa-heron@qa.versidle.com',
      name: 'qa-heron',
      password: 'quiet-harbour-41',
      twoFactor: false,
      username: 'qa_heron',
    }),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
});

test('it refuses to look up a QA user for a token without the QA seeding scope', async () => {
  await using ctx = await setupTest();

  await expect(ctx.unscoped.getUser({ email: 'qa-heron@qa.versidle.com' })).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
});

test('it refuses to check a user ID for a token without the QA seeding scope', async () => {
  await using ctx = await setupTest();

  await expect(ctx.unscoped.hasUser({ id: 'user_1' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
});

test('it keeps a QA user that a token without the QA seeding scope asks to remove', async () => {
  await using ctx = await setupTest();

  const seeded = await seedUser(ctx, { email: 'qa-heron@qa.versidle.com' });

  await expect(
    ctx.unscoped.removeUser({ email: 'qa-heron@qa.versidle.com' }),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });

  expect(readStoredUser(ctx.file, seeded.user.id)).toBeDefined();
});

test('it refuses a token without the scope before it validates the input', async () => {
  await using ctx = await setupTest();

  await expect(ctx.unscoped.getUser({ email: 'not-an-email' })).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
});
