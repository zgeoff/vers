import { expect, test } from 'bun:test';
import { checkRules } from './check-rules';

test('it rejects changed rules before starting the fight', async () => {
  const bytes = new TextEncoder().encode('changed');

  await expect(checkRules(bytes, '0'.repeat(64))).rejects.toThrow('Rules hash mismatch');
});
