import { expect, test } from 'bun:test';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { recordPreviewFailure } from './record-preview-failure';

test('it counts each failed preview once', async () => {
  const metrics = createInMemoryMetrics();

  recordPreviewFailure();
  recordPreviewFailure();

  const count = await metrics.readCounterValue('vers.web.fight_preview.failures');

  expect(count).toBe(2);
});
