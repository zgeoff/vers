import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import type { TestPage } from '../types';

// until the page shows its avatar's fight at that moment or later
export function waitForFrame(page: TestPage, atMs: number) {
  return waitFor(async () => {
    const items = await page.readItems();

    const shown = items.findLast((item) => item.kind === 'frame');

    invariant(shown && shown.frame.atMs >= atMs, `at ${shown?.frame.atMs} ms`);
  });
}
