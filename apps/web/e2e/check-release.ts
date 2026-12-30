import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { z } from 'zod';

const batch = z.object({ links: z.array(z.unknown()), plan: z.unknown() });

export const delivery = z.object({ json: batch });

export function trackRequests(page: Page) {
  const requests: Array<string> = [];

  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;

    if (!path.startsWith('/api/')) {
      return;
    }

    if (path.endsWith('/deliver')) {
      const body = delivery.parse(request.postDataJSON());

      if (body.json.links.length === 0) {
        const kind = body.json.plan === null ? 'empty' : 'plan';

        requests.push(kind);

        return;
      }
    }

    requests.push(path);
  });

  return requests;
}

export async function checkRelease(page: Page) {
  const origin = new URL(page.url()).origin;

  const other = await page.context().newPage();

  await other.goto(`${origin}/activity`);

  await expect(other.getByRole('button', { name: 'Start fight' })).toBeEnabled();

  const visit = await other.locator('meta[name=activity-visit]').getAttribute('content');

  const headers = { origin, 'x-vers-app': '1', 'x-activity-visit': z.string().parse(visit) };
  const list = () => page.request.post(`${origin}/api/game/listAvatars`, { headers, data: {} });

  const rejected = await page.request.post(`${origin}/release`, {
    headers: { ...headers, origin: 'https://invalid.test' },
  });

  expect(rejected.status()).toBe(403);

  await other.evaluate(() => {
    globalThis.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    globalThis.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });

  const resumed = await list();
  const avatars: unknown = await resumed.json();

  expect(avatars).toMatchObject({ json: [{ xp: 0 }] });

  await other.goto('about:blank');

  await expect
    .poll(async () => {
      const response = await list();

      return response.status();
    })
    .toBe(403);

  const duplicate = await page.request.post(`${origin}/release`, { headers });

  expect(duplicate.status()).toBe(204);

  await other.close();
}

export const saleInput = z.object({ yes: z.object({}).nullable() });

const call = z.object({
  avatarID: z.string(),
  feature: z.string(),
  name: z.string(),
  input: z.unknown(),
});

export const featureCall = z.object({ json: call });
