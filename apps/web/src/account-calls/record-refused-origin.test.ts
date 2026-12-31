import { expect, test } from 'bun:test';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { recordRefusedOrigin } from './record-refused-origin';

test('it counts a refused origin', async () => {
  const inMemoryMetrics = createInMemoryMetrics();

  recordRefusedOrigin();

  const refused = await inMemoryMetrics.readCounterValue('vers.web.refused_origins');

  expect(refused).toBe(1);
});
