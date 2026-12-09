// Waits for `work` to settle, or for `timeoutMs` to pass, whichever comes first. A rejection counts
// as settled, so a caller that only needs the work tried never fails on it.
export async function settleWithin(work: Promise<unknown>, timeoutMs: number): Promise<void> {
  await Promise.race([work.catch(() => null), Bun.sleep(timeoutMs)]);
}
