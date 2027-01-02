import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { createFolderSession, createFolderSettings } from '@vers/device-desktop';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { openContext } from '../play-page/open-context';
import { removeGraphics } from '../play-page/remove-graphics';
import type { DeviceOptions, PlayPage } from '../play-page/types';
import { startSuiteWorld } from '../start-suite-world';
import { startAppWindow } from './start-app-window';
import { writeAppFiles } from './write-app-files';

interface AppDevice {
  // holds the app's files in `save` and the player's downloads beside them
  readonly folder: string;
  readonly context: BrowserContext;
  readonly window: ReturnType<typeof startAppWindow>;
}

const readyFolder = process.env['PLAY_APP'];
const built = readyFolder ?? mkdtempSync(join(tmpdir(), 'vers-play-app-'));

// built as the file loads, so no test's time counts it
if (readyFolder === undefined) {
  await writeAppFiles(built);
}

// The desktop app's own page and program on the real services, in an app that is signed in. A browser
// shows the page, because Playwright drives no window of the app.
export async function startAppPage(): Promise<PlayPage> {
  const world = await startSuiteWorld('');

  const devices: Array<AppDevice> = [];
  const faults: Array<string> = [];
  let program = 'program.exe';

  const findDevice = (page: Page) => {
    const found = devices.find((device) => page.url().startsWith(device.window.url.href));

    invariant(found, 'No app shows this page');

    return found;
  };

  const openDevice = async (options: DeviceOptions = {}) => {
    const folder = mkdtempSync(join(tmpdir(), 'vers-app-'));
    const save = join(folder, 'save');

    mkdirSync(save);

    if (options.isSignedIn !== false) {
      const accountID = options.accountID ?? 'simulator';

      createFolderSession(save).write(accountID);
      writeFileSync(join(save, 'token.json'), JSON.stringify(`app-${accountID}`));
    }

    if (options.canPlayOffline === true) {
      createFolderSettings(save).write('vers-scene', 'off');
    }

    const window = startAppWindow({
      page: join(built, 'page'),
      command: [join(built, program), save, join(folder, 'downloads')],
      env: { SUITE_ORIGIN: world.url.origin },
      recordFault: (line) => {
        faults.push(line);
      },
    });

    const context = await openContext(false);

    devices.push({ folder, context, window });

    if (options.hasGraphics === false) {
      await removeGraphics(context);
    }

    const page = await context.newPage();

    page.on('pageerror', (error) => {
      faults.push(String(error));
    });

    page.on('console', (message) => {
      if (message.type() === 'error') {
        faults.push(message.text());
      }
    });

    await page.goto(new URL('/play', window.url).href);

    return page;
  };

  return {
    world,
    faults,
    openDevice,
    setOnline: async (value) => {
      world.setConnected(value);

      if (value) {
        for (const page of devices.flatMap((device) => device.context.pages())) {
          await page.evaluate(() => globalThis.dispatchEvent(new Event('online')));
        }
      }
    },
    setDiskFull: (page, value) => {
      const mark = join(findDevice(page).folder, 'save/disk-is-full');

      if (value) {
        writeFileSync(mark, '');
      } else {
        rmSync(mark);
      }

      return Promise.resolve();
    },
    damageSave: async (page) => {
      const account = join(findDevice(page).folder, 'save/account');

      await rm(account, { recursive: true });
      await mkdir(account);

      await writeFile(
        join(account, 'play.db'),
        'no database has this text in it, whatever its size is',
      );

      return () => rm(account, { recursive: true });
    },
    dropEverything: () => {
      program = 'generous-program.exe';
    },

    // it holds the whole game from the start
    waitUntilSaved: () => Promise.resolve(),
    waitForSignOut: async (page) => {
      await page.getByText('Sign in to play').waitFor();
    },
    downloadSave: async (page) => {
      const downloads = join(findDevice(page).folder, 'downloads');

      await page.getByRole('button', { name: 'Download your save' }).click();

      const file = await waitFor(() => {
        const [found] = existsSync(downloads) ? readdirSync(downloads) : [];

        invariant(found !== undefined, 'The app wrote no file');

        return found;
      });

      // the button waits for the whole file
      await page.locator('button:enabled', { hasText: 'Download your save' }).waitFor();

      return join(downloads, file);
    },
    waitForSecondSave: async (page) => {
      const offline = join(findDevice(page).folder, 'save/offline');
      const readSaves = () => readdirSync(offline).filter((name) => name.startsWith('save-'));

      await waitFor(
        () => {
          invariant(readSaves().length > 1, 'One save is there');
        },
        { intervalMs: 5 },
      );
    },
    crash: async (page) => {
      await findDevice(page).window.killProgram();

      return page;
    },
    closeGame: async (page) => {
      const device = findDevice(page);

      const open = await device.window.closeProgram();

      await page.close();

      return async () => {
        open();

        const next = await device.context.newPage();

        await next.goto(new URL('/play', device.window.url).href);

        return next;
      };
    },
    stop: async () => {
      for (const device of devices) {
        await device.context.close();
        await device.window.stop();

        rmSync(device.folder, { recursive: true, force: true });
      }

      await world.stop();
    },
  };
}
