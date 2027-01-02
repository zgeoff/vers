import { expect, onTestFinished, test } from 'bun:test';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFolderSettings } from '@vers/device-desktop';
import { createTempDir } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import { createAppProcesses } from './create-app-processes';
import { openForTheFirstTime } from './open-for-the-first-time';
import { openWindow } from './open-window';
import { startReleaseSite } from './start-release-site';
import { unpackApp } from './unpack-app';

const pictures = join(import.meta.dir, '../.test-results');

// both happen as the file loads, so no test's time counts them
const unpacked = await unpackApp(join(pictures, 'unpacked'));

await openForTheFirstTime(join(pictures, 'unpacked'), unpacked.window);

function setupTest() {
  const folder = createTempDir('vers-window-').path;
  const save = join(folder, 'save');
  const processes = createAppProcesses(folder);
  const site = startReleaseSite(unpacked.archive, unpacked.build);

  onTestFinished(() => site.stop());

  // an app that a failed test leaves open takes the next test's start for a second one
  onTestFinished(() => processes.kill(/vers-/u));
  cpSync(unpacked.folder, join(folder, 'vers'), { recursive: true });
  mkdirSync(save);

  // A host with no graphics card draws the map on its processor. On Windows that slows half an hour
  // of away play from 5 seconds to over 30.
  createFolderSettings(save).write('vers-scene', 'off');

  const env = {
    ...process.env,
    VERS_SAVE_FOLDER: save,
    VERS_RELEASES_URL: site.url,

    // the web view's own files, on Linux
    XDG_DATA_HOME: join(folder, 'data'),
  };

  const first = join(folder, 'vers', unpacked.window);

  const open = async (app = first) => {
    const opened = await openWindow({ app, env });

    onTestFinished(async () => {
      await opened.stop();
    });

    return opened;
  };

  return {
    processes,
    open,
    newerApp: join(save, 'builds', String(unpacked.build), 'vers', unpacked.window),
    writePicture: (window: Awaited<ReturnType<typeof open>>, name: string) =>
      window.writePicture(join(pictures, `${process.platform}-${name}.png`)),

    // the app is now an older build than the one that the site has
    makeOld: () => {
      writeFileSync(join(folder, 'vers/build.txt'), '1');
    },
    openAgain: () => Bun.spawn([first], { env, stdout: 'inherit', stderr: 'inherit' }).exited,

    // an avatar that has fought for so many minutes with the app closed
    writeFightingSave: (minutes: number) =>
      $`bun ${join(import.meta.dir, '../src/bin/write-fighting-save.ts')} ${save} ${minutes}`.quiet(),
  };
}

test('it opens once, and fights on when it is started again', async () => {
  const ctx = setupTest();

  const opened = await ctx.open();

  await opened.press('Play completely offline');
  await opened.type('Sage');
  await opened.press('Create Avatar');
  await opened.press('Clear the waves');
  await opened.waitForText(/END RUN/u);

  const secondStart = await ctx.openAgain();

  await opened.waitForText(/END RUN/u);
  await ctx.writePicture(opened, 'fight');
  await opened.close();
  await ctx.processes.waitUntilClosed();

  expect(secondStart).toBe(0);
});

test('it keeps the gold of a sale through the death of its program', async () => {
  const ctx = setupTest();

  await ctx.writeFightingSave(10);

  const first = await ctx.open();

  await first.waitForText(/Welcome back/u);
  await ctx.writePicture(first, 'back');
  await first.press('Close');

  // a run that went on while the app is closed would put its rewards over the second window's shop
  await first.press('Engage');
  await first.press('END RUN');

  // the map shows before the end of the run is saved
  await first.waitUntilGone('Engage');
  await first.press('Shop');
  await first.press('Sell ');
  await first.press('Agree');

  const sold = await first.waitForText(/Gold\s+[1-9][\d,]*/iu);

  await ctx.processes.kill(/vers-program/u);
  await first.close();
  await ctx.processes.waitUntilClosed();
  await first.stop();

  const second = await ctx.open();

  // the game opens its first screen by itself
  await second.waitForText(/Your refuge/u);
  await second.press('Shop');

  const kept = await second.waitForText(/Gold\s+[1-9][\d,]*/iu);

  await ctx.writePicture(second, 'gold');
  await second.close();
  await ctx.processes.waitUntilClosed();

  expect(kept).toBe(sold);
});

test('it updates in the middle of a fight, and the newer build fights on', async () => {
  const ctx = setupTest();

  ctx.makeOld();

  await ctx.writeFightingSave(0);

  const old = await ctx.open();

  await old.press('Engage');
  await old.waitForText(/END RUN/u);
  await old.waitForText(/A new version of the game is ready/u);
  await ctx.writePicture(old, 'update');
  await old.press('Update');

  // the newer window opens first, and then starts its program
  await ctx.processes.waitUntilRuns(/builds.+vers-program/u);
  await old.stop();

  // a driver reaches only a window that it has opened
  await ctx.processes.kill(/vers-desktop/u);
  await ctx.processes.waitUntilClosed();

  const newer = await ctx.open(ctx.newerApp);

  await newer.press('Engage');
  await newer.waitForText(/END RUN/u);
  await ctx.writePicture(newer, 'updated');

  const text = await newer.readText();

  await newer.close();
  await ctx.processes.waitUntilClosed();

  expect(text).not.toContain('A new version of the game is ready');
});
