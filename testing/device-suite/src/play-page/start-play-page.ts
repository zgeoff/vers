import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { startSuiteWorld } from '../start-suite-world';
import { makeSite } from './make-site';
import { openContext } from './open-context';
import type { EditScript } from './types';
import { writePlayPages } from './write-play-pages';

interface DeviceOptions {
  readonly isSignedIn?: boolean;

  // it can hold the files of an offline game, and draws no 3D map, which a test host does slowly
  readonly canPlayOffline?: boolean;
}

const readyFolder = process.env['PLAY_PAGES'];
const folder = readyFolder ?? mkdtempSync(join(tmpdir(), 'vers-play-pages-'));

// built as the file loads, so no test's time counts it
if (readyFolder === undefined) {
  await writePlayPages(folder);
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

// The page that players get, on the real services, in a browser that is signed in to the site.
export async function startPlayPage() {
  const edits = new Map<string, EditScript>([
    ['start-device-worker', (script) => FULL_DISK + script],
  ]);

  let site = makeSite({ built: join(folder, 'own'), savedCopy: 'on', edits });
  let isOnline = true;

  const world = await startSuiteWorld('', (request) =>
    isOnline ? site(request, answerMissing) : Promise.resolve(new Response(null, { status: 503 })),
  );

  const contexts: Array<BrowserContext> = [];
  const faults: Array<string> = [];

  const openDevice = async (options: DeviceOptions = {}) => {
    const context = await openContext(options.canPlayOffline === true);

    contexts.push(context);

    if (options.isSignedIn !== false) {
      await context.addCookies([{ name: 'account', value: 'simulator', url: world.url.href }]);
    }

    if (options.canPlayOffline === true) {
      await context.addCookies([{ name: 'vers-scene', value: 'off', url: world.url.href }]);
    }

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
      site = makeSite({ built: join(folder, 'newer'), savedCopy: 'on', edits });
    },
    removeCopies: () => {
      site = makeSite({ built: join(folder, 'own'), savedCopy: 'off', edits });
    },

    // the site gives this script changed from now on, or as it was built
    editScript: (script: string, edit: EditScript | null) => {
      if (edit) {
        edits.set(script, edit);
      } else {
        edits.delete(script);
      }
    },
    stop: async () => {
      for (const context of contexts) {
        await context.close();
      }

      await world.stop();
    },
  };
}

function answerMissing(): Promise<Response> {
  return Promise.resolve(new Response(null, { status: 404 }));
}
