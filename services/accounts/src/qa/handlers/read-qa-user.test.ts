import { expect, test } from 'bun:test';
import type { QAContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { seedUser } from '../../test-utils/seed-user';

async function setupTest() {
  const accounts = await createTestAccounts();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts', scope: 'qa:seed' });

  return {
    file: accounts.file,
    qa: buildRPCTestClient<{ readonly qa: QAContract }>(accounts.app, { token: viewer.token }).qa,
    [Symbol.asyncDispose]: accounts.stop,
  };
}

test('it returns only the ID of a QA user', async () => {
  await using ctx = await setupTest();

  const seeded = await seedUser(ctx, { email: 'qa-heron@qa.versidle.com' });

  await expect(ctx.qa.getUser({ email: 'qa-heron@qa.versidle.com' })).resolves.toStrictEqual({
    id: seeded.user.id,
  });
});

test('it returns null for an address no account holds', async () => {
  await using ctx = await setupTest();

  await expect(ctx.qa.getUser({ email: 'qa-heron@qa.versidle.com' })).resolves.toBeNull();
});

test('it refuses to look up a player outside the QA domain', async () => {
  await using ctx = await setupTest();

  await seedUser(ctx, { email: 'player@example.com' });

  await expect(ctx.qa.getUser({ email: 'player@example.com' })).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });
});
