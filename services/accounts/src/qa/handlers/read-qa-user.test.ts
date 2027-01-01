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
