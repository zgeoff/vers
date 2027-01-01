import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

interface Options {
  executablePath: string | undefined;
  viewport: Parameters<Page['setViewportSize']>[0] | null;
}

// Playwright keeps every page it launches visible and out of the back-forward cache, so these tests
// attach to a browser that runs with its own defaults
export async function openNativeBrowser(options: Options) {
  const directory = await mkdtemp(join(tmpdir(), 'activity-tabs-'));

  const chrome = spawn(
    options.executablePath ?? chromium.executablePath(),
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

  const stop = async () => {
    chrome.kill();

    await closed;
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  };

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

    const page = await context.newPage();

    if (options.viewport) {
      await page.setViewportSize(options.viewport);
    }

    const other = await context.newPage();

    for (const tab of [page, other]) {
      const session = await context.newCDPSession(tab);

      await session.send('Emulation.setFocusEmulationEnabled', { enabled: false });
    }

    await page.bringToFront();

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

    return {
      context,
      page,
      other,
      stop: async () => {
        await browser.close();

        await stop();
      },
    };
  } catch (error) {
    await stop();

    throw error;
  }
}
