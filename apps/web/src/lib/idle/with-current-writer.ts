import { getWriterAbortSignal } from '@vers/idle-client';

// Sends a worker call again when a new writer aborts it. The call must be safe to repeat, because
// the old writer may have carried it out before the abort.
export async function withCurrentWriter<T>(send: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const signal = getWriterAbortSignal();

  try {
    return await send(signal);
  } catch (error) {
    if (!signal.aborted || getWriterAbortSignal() === signal) {
      throw error;
    }
  }

  return withCurrentWriter(send);
}
