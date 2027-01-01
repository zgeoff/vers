import { expect, test } from 'bun:test';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { seedUser } from '../../test-utils/seed-user';

async function setupTest() {
  const accounts = await createTestAccounts();

  return {
    file: accounts.file,
    qa: accounts.createClient().qa,
    [Symbol.asyncDispose]: accounts.stop,
  };
}

test('it finds a user in the QA domain by its ID', async () => {
  await using ctx = await setupTest();

  const seeded = await seedUser(ctx, { email: 'qa-heron@qa.versidle.com' });

  await expect(ctx.qa.hasUser({ id: seeded.user.id })).resolves.toBeTrue();
});

test('it does not count a player outside the QA domain', async () => {
  await using ctx = await setupTest();

  const seeded = await seedUser(ctx, { email: 'player@example.com' });

  await expect(ctx.qa.hasUser({ id: seeded.user.id })).resolves.toBeFalse();
});

test('it does not count an ID that no account holds', async () => {
  await using ctx = await setupTest();

  await expect(ctx.qa.hasUser({ id: 'user_1' })).resolves.toBeFalse();
});
