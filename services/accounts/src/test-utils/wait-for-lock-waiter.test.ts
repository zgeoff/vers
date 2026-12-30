import { expect, test } from 'bun:test';
import { createTestDB, createTestUser } from '@vers/service-test-utils/bun';
import { waitForLockWaiter } from './wait-for-lock-waiter';

test('it resolves once another connection waits for a row lock', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const created = await createTestUser(ctx.db);
  const holder = await ctx.db.startTransaction().execute();

  await holder
    .selectFrom('users')
    .select('id')
    .where('id', '=', created.user.id)
    .forUpdate()
    .execute();

  const waiting = ctx.db
    .selectFrom('users')
    .select('id')
    .where('id', '=', created.user.id)
    .forUpdate()
    .execute();

  await expect(waitForLockWaiter(ctx.db)).toResolve();

  await holder.commit().execute();

  await waiting;
});
