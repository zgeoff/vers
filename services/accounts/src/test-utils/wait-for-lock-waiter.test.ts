import { expect, test } from 'bun:test';
import { createTestDB, createTestUser } from '@vers/service-test-utils/bun';
import { startHeldTransaction } from './start-held-transaction';
import { waitForLockWaiter } from './wait-for-lock-waiter';

test('it resolves once another connection waits for a row lock', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const created = await createTestUser(ctx.db);

  await using holder = await startHeldTransaction(ctx.db);

  await holder.trx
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

  await holder.trx.commit().execute();

  await waiting;
});
