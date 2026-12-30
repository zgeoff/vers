import { expect, test } from 'bun:test';
import { checkLedger } from './check-ledger';

test('it checks ownership, authority, conservation and retries over 100 seeds', () => {
  const result = checkLedger();

  expect(result.batches).toBe(10_000);
  expect(result.completed).toBeGreaterThanOrEqual(1500);
  expect(result.sales).toBeGreaterThan(0);
});
