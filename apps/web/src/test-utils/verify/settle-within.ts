import { setTimeout as sleep } from 'node:timers/promises';

// Waits for `work` to settle, or for `timeoutMs` to pass. A rejection counts as settled. The e2e
// tests run under Node, so this uses `node:timers/promises`, and cancels the timer once settled.
export async function settleWithin(work: Promise<unknown>, timeoutMs: number): Promise<void> {
  const timer = new AbortController();

  try {
    await Promise.race([
      work.catch(() => null),
      sleep(timeoutMs, null, { signal: timer.signal }).catch(() => null),
    ]);
  } finally {
    timer.abort();
  }
}
