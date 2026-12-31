import { expect, test } from 'bun:test';
import { advanceWriterGeneration } from './advance-writer-generation';
import { getWriterAbortSignal } from './get-writer-abort-signal';

test('it returns a live signal for the writer that replaced an aborted one', () => {
  const previous = getWriterAbortSignal();

  advanceWriterGeneration();

  const current = getWriterAbortSignal();

  expect({ current: current.aborted, previous: previous.aborted }).toStrictEqual({
    current: false,
    previous: true,
  });
});
