import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { z } from 'zod';
import { readSummary, watchSummary } from './check-visibility';

for (const mode of ['sleep', 'held', 'automatic', 'offline', 'retry']) {
  test(`Activity lifecycle ${mode}`, async ({ viewport }, info) => {
    test.setTimeout(100_000);

    const executablePath = info.project.use.launchOptions?.executablePath;

    const directory = await mkdtemp(join(tmpdir(), 'activity-tabs-'));

    const chrome = spawn(
      executablePath ?? chromium.executablePath(),
      [
        '--headless',
        '--remote-debugging-port=0',
        '--remote-debugging-address=127.0.0.1',
        `--user-data-dir=${directory}`,
        '--disable-background-networking',
        '--no-first-run',
        'about:blank',
      ],
      { stdio: 'ignore' },
    );

    const closed = once(chrome, 'exit');

    const entry = new URL('../../../testing/foundation/src/bin/serve-activity.ts', import.meta.url);

    const server = spawn('bun', ['--no-env-file', fileURLToPath(entry)], {
      cwd: new URL('../../../', import.meta.url),
      stdio: ['pipe', 'pipe', 'inherit'],
    });

    const exited = once(server, 'exit');

    try {
      let port = '';

      await expect
        .poll(async () => {
          try {
            const file = await readFile(join(directory, 'DevToolsActivePort'), 'utf8');

            port = file.split('\n').at(0) ?? '';
          } catch {
            return false;
          }

          return /^\d+$/u.test(port);
        })
        .toBe(true);

      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
        noDefaults: true,
      });

      const [context] = browser.contexts();

      if (!context) {
        throw new Error('Missing native context');
      }

      const event: unknown = await Promise.race([
        once(createInterface({ input: server.stdout }), 'line'),
        exited,
      ]);

      const [origin] = z.tuple([z.string()]).parse(event);

      const page = await context.newPage();

      if (viewport) {
        await page.setViewportSize(viewport);
      }

      const other = await context.newPage();

      for (const tab of [page, other]) {
        const session = await context.newCDPSession(tab);

        await session.send('Emulation.setFocusEmulationEnabled', { enabled: false });
      }

      await page.bringToFront();

      await watchSummary(page, 'twice');

      await page.addInitScript(() => {
        window.addEventListener('pageshow', (signal) => {
          if (signal.isTrusted && signal.persisted) {
            document.documentElement.dataset['restored'] = 'yes';
          }
        });

        document.addEventListener('visibilitychange', (signal) => {
          if (signal.isTrusted && document.hidden) {
            document.documentElement.dataset['hidden'] = 'yes';
          }
        });
      });

      await page.goto(`${origin}activity`);

      const button = (name: string | RegExp) => page.getByRole('button', { name });

      await expect(button('Start fight')).toBeEnabled();

      if (mode === 'held') {
        await page.getByLabel('Hold proof for testing').check();
      }

      if (mode === 'offline') {
        await page.getByLabel('Disconnect during fight').uncheck();
        await context.setOffline(true);
      }

      await button('Start fight').click();

      await expect(page.locator('.preview-fight').getByText(/^0\.[1-9]/u)).toBeVisible();

      if (mode === 'retry') {
        await page.evaluate(() => {
          const clone = globalThis.structuredClone;
          const data = document.documentElement.dataset;

          data['rejectHide'] = 'yes';

          globalThis.structuredClone = <T>(value: T, options?: StructuredSerializeOptions) => {
            if (
              data['rejectHide'] === 'yes' &&
              typeof value === 'object' &&
              value &&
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
                  'absence' in row.avatar.summary &&
                  row.avatar.summary.absence !== null
                ) {
                  data['rejected'] = 'yes';
                  throw new Error('Rejected visibility save');
                }
              }
            }

            return clone(value, options);
          };
        });
      }

      if (mode === 'sleep' || mode === 'retry') {
        await button('Sleep device').click();

        await expect(button('Wake device')).toBeEnabled();
      }

      if (mode !== 'offline') {
        await other.bringToFront();

        await expect
          .poll(() =>
            page.evaluate(
              () => document.hidden && document.documentElement.dataset['hidden'] === 'yes',
            ),
          )
          .toBe(true);

        if (mode === 'retry') {
          await expect(page.locator('html')).toHaveAttribute('data-rejected', 'yes');

          await page.bringToFront();

          await button('Wake device').click();

          await expect(button('Retry save')).toBeEnabled();

          await button('Retry save').click();

          await expect(button('Retry save')).toBeEnabled();
          await expect(button('Start fight')).toHaveCount(0);
          await expect(page.getByText('Victory', { exact: true })).toHaveCount(0);

          await page.evaluate(() => {
            document.documentElement.dataset['rejectHide'] = 'no';
          });

          await button('Retry save').click();
        }

        if (mode === 'sleep') {
          const cutoff = async () => {
            const savedRow = await readSummary(page);

            return savedRow.absence?.cutoffMs;
          };

          await expect.poll(cutoff).toBeNull();

          const hidden = await readSummary(page);

          await page.bringToFront();

          await expect.poll(cutoff).toBeGreaterThan(0);

          const returned = await readSummary(page);

          expect(returned.absence?.id).toBe(hidden.absence?.id);

          await button('Wake device').click();

          await expect(page.getByTestId('progress')).toContainText('unsent');

          const awake = await readSummary(page);

          expect(awake.absence).toEqual(returned.absence);
        }
      }

      await expect(page.getByTestId('progress')).toContainText('unsent', { timeout: 55_000 });

      const saved = await readSummary(page);

      if (mode === 'held' || mode === 'automatic') {
        expect(saved.absence?.cutoffMs).toBeNull();

        expect(saved.closes).toEqual([
          { absenceID: saved.absence?.id, seen: false, xp: 45, state: 'unsent' },
        ]);

        await page.bringToFront();
      }

      if (mode === 'offline') {
        await context.setOffline(false);
      } else {
        await expect
          .poll(async () => {
            const row = await readSummary(page);

            return row.absence?.cutoffMs;
          })
          .toBeGreaterThan(0);

        if (mode === 'sleep') {
          await restore(page, origin, 'transient');

          await expect(page.getByTestId('progress')).toContainText('unsent');

          const retained = await readSummary(page);

          expect(retained.closes).toEqual(saved.closes);
        }

        await button('Reconnect').click();
      }

      if (mode === 'held') {
        await button('Resume proof').click();
      }

      const ledger = page.getByTestId('ledger');

      await expect(ledger).toHaveText('45 XP, 1 item, 0 gold', { timeout: 25_000 });

      const paid = await readSummary(page);

      if (mode === 'held' || mode === 'automatic') {
        expect(paid.closes).toEqual([
          { absenceID: saved.absence?.id, seen: false, xp: 45, state: 'paid' },
        ]);
      }

      await button('Restart device').click();

      await expect(button('Restart device')).toBeEnabled();

      const reopened = await readSummary(page);

      expect(reopened.closes).toEqual(paid.closes);

      if (mode === 'sleep') {
        await button('Shop').click();

        await expect(button(/^Sell /u)).toBeEnabled();

        await context.setOffline(true);

        const refetch = page.waitForResponse('**/api/features/callFeature');

        await context.setOffline(false);

        const background = await refetch;

        expect(background.request().headers()['x-activity-background']).toBe('1');

        const backgroundCookie = await background.headerValue('set-cookie');

        expect(backgroundCookie).toBeNull();

        await button(/^Sell /u).click();

        await expect(button('Confirm sale')).toBeVisible();

        await restore(page, origin);

        await expect(button('Confirm sale')).toHaveCount(0);

        await button(/^Sell /u).click();

        await expect(button('Confirm sale')).toBeVisible();

        const entered = Promise.withResolvers<void>();
        const resume = Promise.withResolvers<void>();

        await page.route(
          '**/api/features/callFeature',
          async (route) => {
            entered.resolve();

            await resume.promise;

            await route.continue();
          },
          { times: 1 },
        );

        await button('Confirm sale').click();
        await entered.promise;
        await button('Back to Activity').click();

        const afterBack = page.waitForResponse('**/api/game/readRewards');

        resume.resolve();

        const renewed = await afterBack;

        expect(renewed.request().headers()['x-activity-background']).toBeUndefined();

        const renewedCookie = await renewed.headerValue('set-cookie');

        expect(renewedCookie).toContain('Max-Age=900');

        await expect(ledger).toHaveText('45 XP, 0 items, 20 gold');

        await page.unrouteAll();

        await restore(page, origin, 'live');

        await expect(ledger).toHaveText('45 XP, 0 items, 20 gold');

        await restore(page, origin, 'transient');

        await expect(ledger).toHaveText('45 XP, 0 items, 20 gold');

        await restore(page, origin, 'expired');

        await expect(page.getByRole('link', { name: 'Start fresh' })).toBeVisible();
      }

      await browser.close();
    } finally {
      chrome.kill();
      server.stdin.end();

      await Promise.all([exited, closed]);

      await rm(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  });
}

async function restore(
  page: Page,
  origin: string,
  mode: 'shop' | 'live' | 'expired' | 'transient' = 'shop',
) {
  await page.evaluate(() => {
    delete document.documentElement.dataset['restored'];
  });

  const visit = await page.locator('meta[name=activity-visit]').getAttribute('content');

  if (mode !== 'shop') {
    await page.evaluate((fail) => {
      const send = globalThis.fetch;
      const root = document.documentElement;

      delete root.dataset['checking'];

      Object.defineProperty(globalThis, 'fetch', {
        configurable: true,
        writable: true,
        value: async (input: RequestInfo | URL, init?: RequestInit) => {
          if (input instanceof Request && input.url.endsWith('/api/game/listAvatars')) {
            globalThis.fetch = send;

            const response = await send(input, init);

            root.dataset['checking'] = 'yes';

            await new Promise<void>((resolve) => {
              globalThis.addEventListener(
                'release-status',
                () => {
                  resolve();
                },
                { once: true },
              );
            });

            if (fail) {
              throw new TypeError('Lost reply');
            }

            return response;
          }

          return send(input, init);
        },
      });
    }, mode === 'transient');
  }

  await page.goto(`${origin}health`);

  if (mode === 'expired') {
    const released = await page.request.post(`${origin}release`, {
      headers: { origin: new URL(origin).origin, 'x-activity-visit': visit ?? '' },
    });

    expect(released.status()).toBe(204);
  }

  await page.goBack({ waitUntil: 'commit' });

  await expect(page.locator('html')).toHaveAttribute('data-restored', 'yes');

  if (mode !== 'shop') {
    await expect(page.locator('html')).toHaveAttribute('data-checking', 'yes');

    try {
      await expect(page.getByTestId('ledger')).toHaveCount(0);
      await expect(page.getByRole('button')).toHaveCount(0);
      await expect(page.getByText('Checking visit…')).toBeVisible();
    } finally {
      await page.evaluate(() => globalThis.dispatchEvent(new Event('release-status')));
    }

    if (mode === 'transient') {
      const retry = page.getByRole('button', { name: 'Retry connection' });

      await expect(retry).toBeVisible();
      await expect(page.getByRole('link', { name: 'Start fresh' })).toHaveCount(0);
      await expect(page.getByTestId('ledger')).toHaveCount(0);

      await retry.click();
    }
  }
}
