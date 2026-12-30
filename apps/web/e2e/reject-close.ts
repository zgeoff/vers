import type { Page } from '@playwright/test';
import { z } from 'zod';

export async function rejectClose(page: Page, opening = false) {
  const entries: Array<{ kind: string; id: string; previousID?: string | undefined }> = [];

  page.on('request', (request) => {
    if (request.url().endsWith('/deliver')) {
      const entry = z.object({
        kind: z.string(),
        id: z.string(),
        previousID: z.string().optional(),
      });

      const links = z.array(z.object({ entry: entry.optional() }));
      const batch = z.object({ json: z.object({ links }) }).parse(request.postDataJSON());

      for (const link of batch.json.links) {
        if (link.entry) {
          entries.push(link.entry);
        }
      }
    }
  });

  await page.addInitScript((open) => {
    const clone = globalThis.structuredClone;

    globalThis.structuredClone = <T>(value: T, options?: StructuredSerializeOptions) => {
      if (
        typeof value === 'object' &&
        value !== null &&
        'table' in value &&
        value.table === 'avatar' &&
        'value' in value
      ) {
        const rows: Iterable<unknown> = [value.value];

        for (const row of rows) {
          if (
            row !== null &&
            typeof row === 'object' &&
            'avatar' in row &&
            row.avatar !== null &&
            typeof row.avatar === 'object' &&
            'summary' in row.avatar &&
            row.avatar.summary !== null &&
            typeof row.avatar.summary === 'object' &&
            'closes' in row.avatar.summary &&
            Array.isArray(row.avatar.summary.closes) &&
            (open
              ? 'play' in row.avatar &&
                row.avatar.play !== null &&
                typeof row.avatar.play === 'object' &&
                'openStage' in row.avatar.play &&
                Boolean(row.avatar.play.openStage)
              : row.avatar.summary.closes.length > 0) &&
            document.documentElement.dataset['rejectedClose'] !== 'yes'
          ) {
            document.documentElement.dataset['rejectedClose'] = 'yes';
            throw new DOMException('Close save failed', 'DataCloneError');
          }
        }
      }

      return clone(value, options);
    };
  }, opening);

  return entries;
}
