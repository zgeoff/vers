import { expect, test } from 'bun:test';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { recordSignIn } from './record-sign-in';

test('it counts sign-ins', async () => {
  const inMemoryMetrics = createInMemoryMetrics();

  recordSignIn('browser');

  const signIns = await inMemoryMetrics.readCounterValue('vers.accounts.sign_ins');

  expect(signIns).toBe(1);
});
