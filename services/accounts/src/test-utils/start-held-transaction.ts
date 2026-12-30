import type { DB } from '@vers/db';
import type { ControlledTransaction, Kysely } from 'kysely';

interface HeldTransaction extends AsyncDisposable {
  readonly trx: ControlledTransaction<DB>;
}

export async function startHeldTransaction(db: Kysely<DB>): Promise<HeldTransaction> {
  const trx = await db.startTransaction().execute();

  return {
    trx,
    [Symbol.asyncDispose]: async () => {
      if (!trx.isCommitted && !trx.isRolledBack) {
        await trx.rollback().execute();
      }
    },
  };
}
