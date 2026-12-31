import type { Run } from '../types';

// The account has one request on its way at a time, so answers about its time never cross. Calls
// about gear say nothing about time, and queue apart, so a tap never waits for a slow delivery.
export async function queueRequest<T>(
  run: Pick<Run, 'gearNetwork' | 'network'>,
  task: () => Promise<T>,
  queue: 'gearNetwork' | 'network' = 'network',
) {
  const previous = run[queue];
  const gate = Promise.withResolvers<void>();

  run[queue] = gate.promise;

  try {
    await previous;

    return await task();
  } finally {
    gate.resolve();
  }
}
