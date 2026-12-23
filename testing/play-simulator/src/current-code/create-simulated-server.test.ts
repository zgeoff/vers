import { expect, onTestFinished, test } from 'bun:test';
import { createDatabaseFromTemplate } from '@vers/service-test-utils/bun';
import { sql } from 'kysely';
import { createSimulatedServer } from './create-simulated-server';

test('it gives two transactions at one simulated moment different times, each fixed within its own', async () => {
  const databaseURL = await createDatabaseFromTemplate();
  const server = await createSimulatedServer(databaseURL);

  onTestFinished(() => server.stop());

  await server.setNow(Date.UTC(2030, 0, 1));

  const readTimes = async () => {
    const times = await server.db.transaction().execute(async (trx) => {
      const first = await sql`select now()::text as at`.execute(trx);
      const second = await sql`select now()::text as at`.execute(trx);

      return { first: first.rows, second: second.rows };
    });

    return times;
  };

  const earlier = await readTimes();
  const later = await readTimes();

  expect(earlier.first).toStrictEqual(earlier.second);
  expect(later.first).toStrictEqual(later.second);
  expect(later.first).not.toStrictEqual(earlier.first);
});
