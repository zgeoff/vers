import type { Page } from '@playwright/test';

interface LockProbe {
  readonly heldClientIDs: ReadonlyArray<string>;
  readonly pendingCount: number;
}

// `navigator.locks.query()` from the page also reports locks held by the page's dedicated workers
export function readWriterLock(page: Page, lockName: string): Promise<LockProbe> {
  return page.evaluate(async (name) => {
    const state = await navigator.locks.query();

    return {
      heldClientIDs: (state.held ?? [])
        .filter((lock) => lock.name === name)
        .map((lock) => lock.clientId ?? ''),
      pendingCount: (state.pending ?? []).filter((lock) => lock.name === name).length,
    };
  }, lockName);
}
