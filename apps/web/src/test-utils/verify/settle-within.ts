import { setTimeout as sleep } from 'node:timers/promises';

// Playwright runs this under Node, so it can't use `Bun.sleep`.
export async function settleWithin(work: Promise<unknown>, timeoutMs: number): Promise<void> {
  const timer = new AbortController();

  try {
    await Promise.race([settle(work), waitUnlessAborted(timeoutMs, timer.signal)]);
  } finally {
    timer.abort();
  }
}

async function settle(work: Promise<unknown>): Promise<void> {
  try {
    await work;
  } catch {
    // a refusal counts as settled
  }
}

async function waitUnlessAborted(timeoutMs: number, signal: AbortSignal): Promise<void> {
  try {
    await sleep(timeoutMs, null, { signal });
  } catch (error) {
    if (!signal.aborted) {
      throw error;
    }
  }
}
