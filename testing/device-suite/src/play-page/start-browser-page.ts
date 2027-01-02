import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext } from '@playwright/test';
import invariant from 'tiny-invariant';
import { startSuiteWorld } from '../start-suite-world';
import { damageBrowserSave } from './damage-browser-save';
import { makeSite } from './make-site';
import { openContext } from './open-context';
import { removeGraphics } from './remove-graphics';
import type { DeviceOptions, EditScript, PlayPage } from './types';
import { writePlayPages } from './write-play-pages';

// what a site can do to its page, which the desktop app holds as its own
interface BrowserPage extends PlayPage {
  // the site gives another build of the page from now on
  readonly installNewer: () => void;

  // the site takes its copy off each browser
  readonly removeCopies: () => void;

  // the site gives this script changed from now on, or as it was built
  readonly editScript: (script: string, edit: EditScript | null) => void;
}

const readyFolder = process.env['PLAY_PAGES'];
const folder = readyFolder ?? mkdtempSync(join(tmpdir(), 'vers-play-pages-'));

// built as the file loads, so no test's time counts it
if (readyFolder === undefined) {
  await writePlayPages(folder);
}

// No browser lets a test fill its disk, so the page's worker gets this before its own script. While
// the last message says so, each put of a play row fails as it does on a full disk.
const FULL_DISK = `{
  const put = IDBObjectStore.prototype.put;
  let isFull = false;

  new BroadcastChannel('full-disk').onmessage = (event) => {
    isFull = event.data;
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
export async function startBrowserPage(): Promise<BrowserPage> {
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
      const accountID = options.accountID ?? 'simulator';

      await context.addCookies([{ name: 'account', value: accountID, url: world.url.href }]);
    }

    if (options.canPlayOffline === true) {
      await context.addCookies([{ name: 'vers-scene', value: 'off', url: world.url.href }]);
    }

    if (options.hasGraphics === false) {
      await removeGraphics(context);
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
    setOnline: async (value) => {
      isOnline = value;

      world.setConnected(value);

      for (const context of contexts) {
        await context.setOffline(!value);
      }
    },
    setDiskFull: (page, value) =>
      page.evaluate((isFull) => {
        new BroadcastChannel('full-disk').postMessage(isFull);
      }, value),

    damageSave: (page) => damageBrowserSave(page.context(), world.url, 'vers-play'),

    // the content came with the page, so no release of the test's own content reaches it
    dropEverything: () => {
      edits.set('start-game-worker', (script) => {
        // each item of the content drops from one enemy in ten
        const parts = script.split('chance:1e5');

        invariant(parts.length > 1, 'The script holds no chance of a drop');

        return parts.join('chance:1e6');
      });
    },

    // the whole game is on the device once its worker runs the page
    waitUntilSaved: async (page) => {
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
    },
    waitForSignOut: async (page) => {
      await page.waitForURL(new URL('/', world.url).href);
      await page.goto(new URL('/play', world.url).href);
      await page.getByText('Sign in to play').waitFor();
    },
    downloadSave: async (page) => {
      const downloading = page.waitForEvent('download');

      await page.getByRole('button', { name: 'Download your save' }).click();

      const download = await downloading;

      return download.path();
    },
    waitForSecondSave: async (page) => {
      await page.waitForFunction(
        async () => {
          const storage = await navigator.storage.getDirectory();
          const names = await Array.fromAsync(storage.keys());

          return names.filter((name) => name.startsWith('vers-play-offline-')).length > 1;
        },
        undefined,
        { polling: 20 },
      );
    },

    // a browser ends the device with its last page
    crash: async (page) => {
      const next = await page.context().newPage();

      await page.close();
      await next.goto(new URL('/play', world.url).href);

      return next;
    },
    closeGame: async (page) => {
      const context = page.context();

      await page.close();

      return async () => {
        const next = await context.newPage();

        await next.goto(new URL('/play', world.url).href);

        return next;
      };
    },
    installNewer: () => {
      site = makeSite({ built: join(folder, 'newer'), savedCopy: 'on', edits });
    },
    removeCopies: () => {
      site = makeSite({ built: join(folder, 'own'), savedCopy: 'off', edits });
    },
    editScript: (script, edit) => {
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
