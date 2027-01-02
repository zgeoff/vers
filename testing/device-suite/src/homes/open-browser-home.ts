import { expect } from 'bun:test';
import type { Browser, Page } from '@playwright/test';
import { waitFor } from '@zgeoff/testing';
import type { DeviceHome, PageDevice, SaveCalls, TestPage } from '../types';

interface BrowserHomeParts {
  readonly browser: Browser;
  readonly kind: 'shared' | 'tab';
  readonly url: URL;
  readonly waitForHeld: () => Promise<void>;
}

// what the suite's page puts on its window
declare global {
  var suiteDevice: PageDevice;
  var suiteSave: SaveCalls;
  var killSuiteWorker: () => void;
}

// A browser's profile. Its pages share one worker, or each has its own.
export async function openBrowserHome(parts: BrowserHomeParts): Promise<DeviceHome> {
  const context = await parts.browser.newContext();

  const pages = new Set<Page>();

  const open = async (search: string) => {
    const page = await context.newPage();

    page.on('pageerror', (error) => {
      console.error(String(error));
    });

    page.on('console', (message) => {
      console.error(message.text());
    });

    await page.goto(new URL(`/${search}`, parts.url).href);

    return page;
  };

  // a page with no worker, for the save alone
  const save = await open('');

  const kill = async () => {
    for (const page of pages) {
      await page.evaluate(() => {
        globalThis.killSuiteWorker();
      });
    }

    // a shared worker ends with its last page
    await Promise.all([...pages].map((page) => page.close()));

    pages.clear();

    // a worker still runs for a moment after its pages close, and the browser frees its locks only
    // once it is gone, so the next step meets no device that is still dying
    await waitFor(
      async () => {
        const held = await save.evaluate(async () => {
          const state = await navigator.locks.query();

          return state.held?.map((lock) => lock.name);
        });

        expect(held).toStrictEqual([]);
      },
      { label: 'the device to die' },
    );
  };

  return {
    folder: null,
    openPage: async (build = 1): Promise<TestPage> => {
      const page = await open(`?worker=${parts.kind}&build=${build}`);

      pages.add(page);

      return {
        ...createPageCalls(page),
        close: async () => {
          pages.delete(page);

          await page.close();
        },
      };
    },
    kill,
    waitForDeath: async () => {
      await parts.waitForHeld();

      await kill();
    },
    signInAs: (accountID) => save.evaluate((id) => globalThis.suiteSave.signInAs(id), accountID),
    readRows: () => save.evaluate(() => globalThis.suiteSave.readRows()),
    writeRow: (row) => save.evaluate((sent) => globalThis.suiteSave.writeRow(sent), row),
    eraseStorage: () => save.evaluate(() => globalThis.suiteSave.eraseStorage()),
    stop: () => context.close(),
  };
}

function createPageCalls(page: Page): PageDevice {
  return {
    startWatch: (id) => page.evaluate((sent) => globalThis.suiteDevice.startWatch(sent), id),
    readItems: () => page.evaluate(() => globalThis.suiteDevice.readItems()),
    listAvatars: () => page.evaluate(() => globalThis.suiteDevice.listAvatars()),
    readAvatar: (input) => page.evaluate((sent) => globalThis.suiteDevice.readAvatar(sent), input),
    readContent: (input) =>
      page.evaluate((sent) => globalThis.suiteDevice.readContent(sent), input),
    readMap: (input) => page.evaluate((sent) => globalThis.suiteDevice.readMap(sent), input),
    readNotices: () => page.evaluate(() => globalThis.suiteDevice.readNotices()),
    readUnsent: () => page.evaluate(() => globalThis.suiteDevice.readUnsent()),
    setVisible: (input) => page.evaluate((sent) => globalThis.suiteDevice.setVisible(sent), input),
    chooseAvatar: (input) =>
      page.evaluate((sent) => globalThis.suiteDevice.chooseAvatar(sent), input),
    startStage: (input) => page.evaluate((sent) => globalThis.suiteDevice.startStage(sent), input),
    leaveStage: (input) => page.evaluate((sent) => globalThis.suiteDevice.leaveStage(sent), input),
    writeChoice: (input) =>
      page.evaluate((sent) => globalThis.suiteDevice.writeChoice(sent), input),
    prepareGear: (input) =>
      page.evaluate((sent) => globalThis.suiteDevice.prepareGear(sent), input),
    releaseGear: (input) =>
      page.evaluate((sent) => globalThis.suiteDevice.releaseGear(sent), input),
    setAfterDefeat: (input) =>
      page.evaluate((sent) => globalThis.suiteDevice.setAfterDefeat(sent), input),
    setAtBreak: (input) => page.evaluate((sent) => globalThis.suiteDevice.setAtBreak(sent), input),
    endRun: (input) => page.evaluate((sent) => globalThis.suiteDevice.endRun(sent), input),
    signIn: () => page.evaluate(() => globalThis.suiteDevice.signIn()),
    signOut: (input) => page.evaluate((sent) => globalThis.suiteDevice.signOut(sent), input),
    sendAll: () => page.evaluate(() => globalThis.suiteDevice.sendAll()),
    askForNews: () => page.evaluate(() => globalThis.suiteDevice.askForNews()),
    acknowledgeCloses: (input) =>
      page.evaluate((sent) => globalThis.suiteDevice.acknowledgeCloses(sent), input),
    dismissNotice: (input) =>
      page.evaluate((sent) => globalThis.suiteDevice.dismissNotice(sent), input),
    server: {
      renameAvatar: (input) =>
        page.evaluate((sent) => globalThis.suiteDevice.server.renameAvatar(sent), input),
    },
  };
}
