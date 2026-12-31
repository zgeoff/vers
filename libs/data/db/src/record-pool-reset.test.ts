import { expect, test } from 'bun:test';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { recordPoolReset } from './record-pool-reset';

test('it counts each pool reset', async () => {
  const inMemoryMetrics = createInMemoryMetrics();

  recordPoolReset();
  recordPoolReset();

  await expect(inMemoryMetrics.readCounterDataPoints('vers.db.pool_resets')).resolves.toStrictEqual(
    [{ attributes: {}, value: 2 }],
  );
});

test('it stays inert without a registered meter provider', () => {
  expect(() => {
    recordPoolReset();
  }).not.toThrow();
});
