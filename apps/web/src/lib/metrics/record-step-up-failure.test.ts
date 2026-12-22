import { expect, test } from 'bun:test';
import { createInMemoryMetrics } from '@vers/test-utils/bun';
import { recordStepUpFailure } from './record-step-up-failure';

test('it counts failed step-up attempts', async () => {
  const inMemoryMetrics = createInMemoryMetrics();

  recordStepUpFailure();
  recordStepUpFailure();

  const dataPoints = await inMemoryMetrics.readCounterDataPoints('vers.web.step_up_failures');

  expect(dataPoints.map((dataPoint) => dataPoint.value)).toStrictEqual([2]);
});
