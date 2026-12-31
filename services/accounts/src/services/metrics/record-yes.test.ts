import { expect, test } from 'bun:test';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { recordYes } from './record-yes';

test('it counts signed yeses', async () => {
  const inMemoryMetrics = createInMemoryMetrics();

  recordYes();

  const yeses = await inMemoryMetrics.readCounterValue('vers.accounts.yeses');

  expect(yeses).toBe(1);
});
