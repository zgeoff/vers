import { expect, test } from 'bun:test';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { recordWrongPassword } from './record-wrong-password';

test('it counts wrong passwords', async () => {
  const inMemoryMetrics = createInMemoryMetrics();

  recordWrongPassword();

  const wrong = await inMemoryMetrics.readCounterValue('vers.accounts.wrong_passwords');

  expect(wrong).toBe(1);
});
