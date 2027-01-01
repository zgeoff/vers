import type { Run } from '../types';

// The account has one request on its way at a time, so answers about its time never cross.
export async function queueRequest<T>(run: Run, task: () => Promise<T>) {
  const previous = run.network;
  const gate = Promise.withResolvers<void>();

  run.network = gate.promise;

  try {
    await previous;

    return await task();
  } finally {
    gate.resolve();
  }
}
