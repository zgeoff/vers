import { expect, test } from 'bun:test';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { recordWrongCode } from './record-wrong-code';

test('it counts wrong codes', async () => {
  const inMemoryMetrics = createInMemoryMetrics();

  recordWrongCode();

  const wrong = await inMemoryMetrics.readCounterValue('vers.accounts.wrong_codes');

  expect(wrong).toBe(1);
});
