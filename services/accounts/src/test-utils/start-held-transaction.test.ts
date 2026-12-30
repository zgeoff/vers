import { expect, test } from 'bun:test';
import { createTestDB, createTestUser } from '@vers/service-test-utils/bun';
import { startHeldTransaction } from './start-held-transaction';

test('it rolls back a transaction the test never committed', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const held = await startHeldTransaction(ctx.db);

  await createTestUser(held.trx);

  await held[Symbol.asyncDispose]();

  const users = await ctx.db.selectFrom('users').select('id').execute();

  expect(users).toBeEmpty();
});

test('it keeps what the test committed', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const held = await startHeldTransaction(ctx.db);
  const created = await createTestUser(held.trx);

  await held.trx.commit().execute();
  await held[Symbol.asyncDispose]();

  const users = await ctx.db.selectFrom('users').select('id').execute();

  expect(users).toStrictEqual([{ id: created.user.id }]);
});
