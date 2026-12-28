import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { z } from 'zod';

const close = z.object({
  absenceID: z.string().nullable(),
  seen: z.boolean(),
  state: z.string(),
  xp: z.number(),
});

const summary = z.object({
  absence: z.object({ id: z.string(), cutoffMs: z.number().nullable() }).nullable(),
  closes: z.array(close),
});

export async function watchSummary(page: Page, loss: string) {
  if (loss !== 'none' && loss !== 'twice') {
    return;
  }

  // Observe the memory store's readAvatar copies without changing the writer.
  await page.addInitScript(() => {
    const clone = globalThis.structuredClone;

    globalThis.structuredClone = <T>(value: T, options?: StructuredSerializeOptions) => {
      const copy = clone(value, options);

      if (copy !== null && typeof copy === 'object' && 'summary' in copy && 'play' in copy) {
        document.documentElement.dataset['savedSummary'] = JSON.stringify(copy.summary);
      }

      return copy;
    };
  });
}

export async function readSummary(page: Page) {
  const data = await page.locator('html').getAttribute('data-saved-summary');

  return summary.parse(JSON.parse(data ?? 'null'));
}

export async function checkReturn(page: Page, loss: string) {
  if (loss === 'none') {
    const cold = await readSummary(page);

    expect(cold.absence?.cutoffMs).toBeGreaterThan(0);
    expect(cold.closes).toMatchObject([{ absenceID: null, seen: true }]);
  }

  if (loss !== 'twice') {
    return null;
  }

  const hidden = await readSummary(page);

  expect(hidden.absence?.cutoffMs).toBeNull();

  expect(hidden.closes).toEqual([
    { absenceID: hidden.absence?.id, seen: false, state: 'unsent', xp: 45 },
  ]);

  await page.evaluate(() => {
    globalThis.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    document.dispatchEvent(new Event('visibilitychange'));
  });

  await expect
    .poll(async () => {
      const saved = await readSummary(page);

      return saved.absence?.cutoffMs;
    })
    .toBeGreaterThan(0);

  const returned = await readSummary(page);

  expect(returned.absence?.id).toBe(hidden.absence?.id);
  expect(returned.closes).toEqual(hidden.closes);

  return async () => {
    const saved = await readSummary(page);

    expect(saved.absence).toEqual(returned.absence);

    expect(saved.closes).toEqual([
      { absenceID: hidden.absence?.id, seen: false, state: 'paid', xp: 45 },
    ]);
  };
}

export async function hidePage(page: Page, loss: string) {
  if (loss !== 'twice') {
    return;
  }

  await page.evaluate(() => {
    globalThis.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
