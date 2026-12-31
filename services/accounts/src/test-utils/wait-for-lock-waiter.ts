import type { DB } from '@vers/db';
import { waitFor } from '@zgeoff/testing';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import invariant from 'tiny-invariant';

export async function waitForLockWaiter(db: Kysely<DB>): Promise<void> {
  await waitFor(async () => {
    const waiters = await sql`
      select pid from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'
    `.execute(db);

    invariant(waiters.rows.length > 0, 'no connection waits for a lock');
  });
}
