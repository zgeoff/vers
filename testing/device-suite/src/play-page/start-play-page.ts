import { onTestFinished } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, firefox, webkit } from '@playwright/test';
import type { BrowserContext } from '@playwright/test';
import { makePlayPage } from '@vers/web/play-page';
import { startSuiteWorld } from '../start-suite-world';
import { writePlayPage } from './write-play-page';

const types = { chromium, firefox, webkit };
const name = process.env['DEVICE_HOST']?.split('-')[0] ?? 'chromium';
const type = Object.entries(types).find(([known]) => known === name)?.[1];

if (!type) {
  throw new Error(`No such browser: ${name}`);
}

const folder = mkdtempSync(join(tmpdir(), 'vers-play-page-'));

// built and launched as the file loads, so no test's time counts it
await writePlayPage(folder);

// without a graphics card, Firefox draws in 3D only on a display, which xvfb-run gives it
const browser = await type.launch({ headless: name !== 'firefox' });

// The page that players get, on the real services, in a browser that is signed in to the site.
export async function startPlayPage() {
  let site = makeSite(folder, 'on');
  let isOnline = true;

  const world = await startSuiteWorld('', (request) =>
    isOnline ? site(request, answerMissing) : Promise.resolve(new Response(null, { status: 503 })),
  );

  const contexts: Array<BrowserContext> = [];
  const faults: Array<string> = [];

  // each context has a save of its own, as another device has
  const openDevice = async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

    contexts.push(context);

    await context.addCookies([{ name: 'account', value: 'simulator', url: world.url.href }]);

    const page = await context.newPage();

    page.on('pageerror', (error) => {
      faults.push(String(error));
    });

    // a policy that blocks something says so here alone
    page.on('console', (message) => {
      if (message.type() === 'error') {
        faults.push(message.text());
      }
    });

    await page.goto(new URL('/play', world.url).href);

    return page;
  };

  return {
    world,
    faults,
    openDevice,

    // nothing of the site answers, as in flight mode
    setOnline: async (value: boolean) => {
      isOnline = value;

      world.setConnected(value);

      for (const context of contexts) {
        await context.setOffline(!value);
      }
    },

    // the site gives another build of the page from now on
    installNewer: async () => {
      const newer = mkdtempSync(join(tmpdir(), 'vers-play-newer-'));

      onTestFinished(() => {
        rmSync(newer, { recursive: true, force: true });
      });

      // it goes into the page's script, whose name then changes
      await writePlayPage(newer, { VITE_SENTRY_DSN: 'https://key@errors.test/1' });

      site = makeSite(newer, 'on');
    },
    removeCopies: () => {
      site = makeSite(folder, 'off');
    },
    stop: async () => {
      for (const context of contexts) {
        await context.close();
      }

      await world.stop();
    },
  };
}

// the page as one build of the web server gives it
function makeSite(built: string, savedCopy: 'off' | 'on') {
  return makePlayPage({
    sentryOrigin: null,
    savedCopy,
    serveFile: async (request, next) => {
      const file = Bun.file(join(built, new URL(request.url).pathname));

      const isThere = await file.exists();

      return isThere ? new Response(file) : next();
    },
  });
}

function answerMissing(): Promise<Response> {
  return Promise.resolve(new Response(null, { status: 404 }));
}
