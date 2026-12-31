import { mkdtempSync } from 'node:fs';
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

const servePage = makePlayPage({
  sentryOrigin: null,
  serveFile: async (request, next) => {
    const file = Bun.file(join(folder, new URL(request.url).pathname));

    const isThere = await file.exists();

    return isThere ? new Response(file) : next();
  },
});

// The page that players get, on the real services, in a browser that is signed in to the site.
export async function startPlayPage() {
  const world = await startSuiteWorld('', (request) => servePage(request, readMissing));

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
    stop: async () => {
      for (const context of contexts) {
        await context.close();
      }

      await world.stop();
    },
  };
}

function readMissing(): Promise<Response> {
  return Promise.resolve(new Response(null, { status: 404 }));
}
