import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { z } from 'zod';
import type { FightFrame } from '../src/fight/types';

const report = z.object({
  moments: z.array(z.unknown()).length(73),
  momentsLeftOut: z.literal(0),
  seconds: z.number(),
  end: z.string(),
});

test('matches the workshop through defeat, navigation and retry', async ({ page }) => {
  const path = process.env['FIGHT_TRACE'];

  assert.ok(path !== undefined && path !== '');

  const data: unknown = JSON.parse(readFileSync(path, 'utf8'));
  const trace = report.parse(data);

  assert.equal(
    createHash('sha256').update(JSON.stringify(trace.moments)).digest('hex'),
    'c5f5138abb179846fc3a911f882210a8ecbf4d5ed838f62695d80271026e985e',
  );

  const hits = trace.moments.flatMap((entry) => {
    const hit = z
      .object({
        kind: z.literal('hit-finished'),
        hit: z.object({ to: z.literal('avatar-0') }),
        atSeconds: z.number(),
        lost: z.object({ points: z.number(), left: z.number() }),
      })
      .safeParse(entry);

    return hit.success ? [hit.data] : [];
  });

  assert.deepEqual(
    hits.map((moment) => moment.lost.points),
    Array.from({ length: 20 }, () => 10),
  );

  const groups = new Map(
    hits.map((moment) => [Math.ceil(moment.atSeconds * 1000), moment.lost.left]),
  );

  const waves = trace.moments.flatMap((entry) => {
    const wave = z
      .object({
        kind: z.literal('enemies-arrived'),
        group: z.int(),
        atSeconds: z.number(),
      })
      .safeParse(entry);

    return wave.success ? [[Math.ceil(wave.data.atSeconds * 1000), wave.data.group]] : [];
  });

  assert.equal(groups.size, 10);
  assert.equal(waves.length, 5);

  const origin = 'http://127.0.0.1:8080';
  const unexpected: Array<string> = [];

  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());

    if (
      url.origin === origin &&
      ['/', '/activity', '/app.js', '/app.css', '/worker.js', '/rules.js', '/input.json'].includes(
        url.pathname,
      ) &&
      route.request().method() === 'GET'
    ) {
      return route.continue();
    }

    unexpected.push(url.pathname);

    return route.abort();
  });

  let peak = 0;

  page.on('worker', () => {
    peak = Math.max(peak, page.workers().length);
  });

  const frames: Array<FightFrame> = [];

  await page.exposeFunction('recordFrame', (frame: FightFrame) => frames.push(frame));

  const writes: Array<string> = [];

  const session = await page.context().newCDPSession(page);

  session.on('DOMStorage.domStorageItemAdded', () => {
    writes.push('added');
  });

  session.on('DOMStorage.domStorageItemUpdated', () => {
    writes.push('updated');
  });

  session.on('DOMStorage.domStorageItemRemoved', () => {
    writes.push('removed');
  });

  session.on('DOMStorage.domStorageItemsCleared', () => {
    writes.push('cleared');
  });

  await session.send('DOMStorage.enable');

  await page.addInitScript((binding) => {
    const hasRecorder = (
      target: object,
    ): target is Record<typeof binding, (frame: unknown) => void> =>
      typeof Reflect.get(target, binding) === 'function';

    globalThis.Worker = new Proxy(Worker, {
      construct(Target, args: ConstructorParameters<typeof Worker>) {
        const worker = new Target(...args);

        worker.addEventListener('message', (event: MessageEvent<unknown>) => {
          const target: object = globalThis;

          if (hasRecorder(target)) {
            target[binding](event.data);
          }
        });

        return worker;
      },
    });
  }, 'recordFrame' as const);

  await page.goto(`${origin}/activity?sample`);
  await page.getByText('Wave 1 of 5').waitFor();
  await page.reload();
  await page.getByText('Wave 1 of 5').waitFor();
  await page.getByRole('button', { name: /Close/u }).click();
  await page.getByRole('link', { name: 'Activity' }).waitFor();

  await expect.poll(() => page.workers().length).toBe(0);

  frames.length = 0;

  await page.getByRole('link', { name: 'Activity' }).click();

  await expect(
    page.getByText('Fight 14 · Sample · No progress saved or rewards earned', { exact: true }),
  ).toBeInViewport({ ratio: 1 });

  for (const wave of [1, 2, 3, 4, 5]) {
    await page.getByText(`Wave ${wave} of 5`).waitFor();

    const fits = await page
      .getByRole('dialog')
      .evaluate(
        (dialog) =>
          dialog.scrollHeight <= dialog.clientHeight && dialog.scrollWidth <= dialog.clientWidth,
      );

    expect(fits, `Wave ${wave}`).toBe(true);

    if (wave === 3) {
      await expect(page.getByText('90 / 200 life', { exact: true })).toBeInViewport();
    }
  }

  await page.getByText('Defeat').waitFor();

  await expect(page.getByText('0 / 200 life', { exact: true })).toBeVisible();
  await expect(page.getByText('12.251 s')).toBeVisible();
  await expect.poll(() => page.workers().length).toBe(0);

  assert.deepEqual(
    frames
      .filter((frame, index) => frame.life !== frames[index - 1]?.life)
      .slice(1)
      .map((frame) => [frame.atMs, frame.life]),
    [...groups],
  );

  assert.deepEqual(
    frames
      .filter((frame, index) => frame.encounter.group !== frames[index - 1]?.encounter.group)
      .map((frame) => [frame.atMs, frame.encounter.group]),
    waves,
  );

  const last = frames.at(-1);

  assert.ok(last);

  assert.deepEqual(
    [last.atMs, last.end, last.cause, last.life, last.encounter.group],
    [trace.seconds * 1000, 'defeated', trace.end, 0, 4],
  );

  const retry = page.getByRole('button', { name: 'Fight again' });

  await expect(retry).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('12.251 s')).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('0 / 200 life', { exact: true })).toBeInViewport({ ratio: 1 });

  const layout = await page.getByRole('dialog').evaluate((dialog) => {
    const heading = dialog.querySelector('h1');
    const close = dialog.querySelector('button');

    if (!heading || !close) {
      throw new Error('Missing heading or close button');
    }

    const range = document.createRange();

    range.selectNodeContents(heading);

    return {
      fits: dialog.scrollHeight <= dialog.clientHeight && dialog.scrollWidth <= dialog.clientWidth,
      clear: range.getBoundingClientRect().right <= close.getBoundingClientRect().left,
    };
  });

  expect(layout).toStrictEqual({ fits: true, clear: true });

  await page.screenshot({ path: test.info().outputPath('defeat.jpg'), quality: 60 });
  await retry.click();
  await page.getByText('Wave 1 of 5').waitFor();

  expect(page.workers()).toHaveLength(1);
  expect(peak).toBe(1);

  const storage = await page.evaluate(async () => [
    localStorage.length,
    sessionStorage.length,
    document.cookie,
    await indexedDB.databases(),
    await caches.keys(),
  ]);

  assert.deepEqual(storage, [0, 0, '', [], []]);

  // Wait for storage notifications, including named writes deleted in the same turn.
  await session.send('DOMStorage.getDOMStorageItems', {
    storageId: { securityOrigin: origin, isLocalStorage: false },
  });

  assert.deepEqual(writes, []);
  assert.deepEqual(unexpected, []);

  await expect(page).toHaveURL(`${origin}/activity?sample=true`);

  await page.reload();

  await expect(page.getByText('Wave 1 of 5')).toBeVisible();
});

test('stops on changed release bytes', async ({ page }) => {
  await page.route('**/rules.js', (route) => route.fulfill({ body: 'changed' }));
  await page.goto('http://127.0.0.1:8080/activity?sample');

  await expect(page.getByRole('alert')).toBeVisible();
  await expect.poll(() => page.workers().length).toBe(0);
  await expect(page.getByRole('button', { name: 'Fight again' })).toHaveCount(0);
});

test('restores landscape Activity after the first frame', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('http://127.0.0.1:8080/activity?sample');

  const dialog = page.getByRole('dialog');

  await page.getByText('Wave 1 of 5').waitFor();

  await dialog.evaluate((element) => {
    element.scrollTo(0, 70);
  });

  await expect(dialog).toHaveJSProperty('scrollTop', 70);

  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Activity' }).waitFor();

  const loading = Promise.withResolvers<void>();

  await page.route(
    '**/rules.js',
    async (route) => {
      await loading.promise;

      await route.abort();
    },
    { times: 1 },
  );

  const requested = page.waitForRequest('**/rules.js');

  await page.goBack();

  await requested;

  await page.getByText('Entering the woods…').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Activity' }).waitFor();

  loading.resolve();

  await page.goBack();
  await page.getByText('Wave 1 of 5').waitFor();

  await expect(dialog).toHaveJSProperty('scrollTop', 70);
});

test('restores each history entry once and respects scrolling while loading', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 155 });

  const dialog = page.getByRole('dialog');
  const activity = page.getByRole('link', { name: 'Activity' });
  const wave = page.getByText('Wave 1 of 5');

  await page.goto('http://127.0.0.1:8080/activity?sample');
  await wave.waitFor();

  await dialog.evaluate((element) => {
    element.scrollTo(0, 70);
  });

  await expect(dialog).toHaveJSProperty('scrollTop', 70);

  await page.keyboard.press('Escape');
  await activity.waitFor();

  await page.evaluate(() => {
    window.scrollTo(0, 25);
  });

  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(25);

  await page.goBack();
  await wave.waitFor();

  await expect(dialog).toHaveJSProperty('scrollTop', 70);

  await page.goForward();
  await activity.waitFor();

  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(25);

  const loading = Promise.withResolvers<void>();

  await page.route(
    '**/rules.js',
    async (route) => {
      await loading.promise;

      await route.continue();
    },
    { times: 1 },
  );

  await page.goBack();
  await page.getByText('Entering the woods…').waitFor();
  await dialog.hover();
  await page.mouse.wheel(0, 10);

  await expect(dialog).toHaveJSProperty('scrollTop', 10);

  loading.resolve();

  await wave.waitFor();

  await expect(dialog).toHaveJSProperty('scrollTop', 10);

  await page.keyboard.press('Escape');
  await activity.click();

  await expect(page).toHaveURL(/activity\?sample=true$/u);

  await page.reload();
  await wave.waitFor();

  await expect(dialog).toHaveJSProperty('scrollTop', 0);

  const storage = await page.evaluate(() => [localStorage.length, sessionStorage.length]);

  expect(storage).toEqual([0, 0]);
});
