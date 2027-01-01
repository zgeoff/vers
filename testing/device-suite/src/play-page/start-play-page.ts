import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, firefox, webkit } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { makePlayPage } from '@vers/web/play-page';
import { startSuiteWorld } from '../start-suite-world';
import { writePlayPages } from './write-play-pages';

const types = { chromium, firefox, webkit };
const name = process.env['DEVICE_HOST']?.split('-')[0] ?? 'chromium';
const type = Object.entries(types).find(([known]) => known === name)?.[1];

if (!type) {
  throw new Error(`No such browser: ${name}`);
}

const readyFolder = process.env['PLAY_PAGES'];
const folder = readyFolder ?? mkdtempSync(join(tmpdir(), 'vers-play-pages-'));

// built and launched as the file loads, so no test's time counts it
if (readyFolder === undefined) {
  await writePlayPages(folder);
}

// without a graphics card, Firefox draws in 3D only on a display, which xvfb-run gives it
const browser = await type.launch({ headless: name !== 'firefox' });

// The page that players get, on the real services, in a browser that is signed in to the site.
export async function startPlayPage() {
  let site = makeSite(join(folder, 'own'), 'on');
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

    // no save of this page's device works from now on
    fillDisk: (page: Page) =>
      page.evaluate(() => {
        new BroadcastChannel('full-disk').postMessage(null);
      }),

    // the site gives another build of the page from now on
    installNewer: () => {
      site = makeSite(join(folder, 'newer'), 'on');
    },
    removeCopies: () => {
      site = makeSite(join(folder, 'own'), 'off');
    },
    stop: async () => {
      for (const context of contexts) {
        await context.close();
      }

      await world.stop();
    },
  };
}

// No browser lets a test fill its disk, so the page's worker gets this before its own script. From
// the first message on, each put of a play row fails as it does on a full disk.
const FULL_DISK = `{
  const put = IDBObjectStore.prototype.put;
  let isFull = false;

  new BroadcastChannel('full-disk').onmessage = () => {
    isFull = true;
  };

  IDBObjectStore.prototype.put = function (...args) {
    if (isFull && this.keyPath === 'id') {
      throw new DOMException('The disk is full', 'QuotaExceededError');
    }

    return put.apply(this, args);
  };
}
`;

// the page as one build of the web server gives it
function makeSite(built: string, savedCopy: 'off' | 'on') {
  return makePlayPage({
    sentryOrigin: null,
    savedCopy,
    readScene: () => Promise.resolve('on'),
    serveFile: async (request, next) => {
      const file = Bun.file(join(built, new URL(request.url).pathname));

      const isThere = await file.exists();

      if (!isThere) {
        return next();
      }

      if (!request.url.includes('/start-device-worker-')) {
        return new Response(file);
      }

      const script = await file.text();

      return new Response(FULL_DISK + script, { headers: { 'content-type': file.type } });
    },
  });
}

function answerMissing(): Promise<Response> {
  return Promise.resolve(new Response(null, { status: 404 }));
}
