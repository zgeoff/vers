import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { z } from 'zod';

const close = z.object({ entry: z.object({ kind: z.literal('close-stage'), id: z.string() }) });

export async function holdDelivery(page: Page) {
  const accepted = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();

  await page.route('**/api/game/deliver', async (route) => {
    const delivery = z.object({ links: z.array(z.unknown()) });
    const [input] = z.array(delivery).parse(route.request().postDataJSON());
    const last = close.safeParse(input?.links.at(-1));

    if (!last.success) {
      await route.fallback();

      return;
    }

    const landed = { outcome: { kind: 'landed' }, lastStoredID: last.data.entry.id };

    const reply = await route.fetch();
    const first: unknown = await reply.json();

    expect(first).toMatchObject(landed);

    accepted.resolve();

    await release.promise;

    const duplicate = await route.fetch();
    const second: unknown = await duplicate.json();

    expect(second).toMatchObject(landed);

    await route.fulfill({ response: reply });
  });

  return { accepted: accepted.promise, release: release.resolve };
}
