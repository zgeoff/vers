import { expect, test } from 'bun:test';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFolderSettings } from '@vers/device-desktop';
import { registerTestCleanup, waitFor } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import { createAppProcesses } from './create-app-processes';
import { freezeWebView } from './freeze-web-view';
import { openForTheFirstTime } from './open-for-the-first-time';
import { openWindow } from './open-window';
import { startReleaseSite } from './start-release-site';
import { startReportSite } from './start-report-site';
import { unpackApp } from './unpack-app';
import { writeRestedSave } from './write-rested-save';

const pictures = join(import.meta.dir, '../.test-results');

// all three happen as the file loads, so no test's time counts them
const unpacked = await unpackApp(join(pictures, 'unpacked'));

await openForTheFirstTime(join(pictures, 'unpacked'), unpacked.window);

const restedSave = await writeRestedSave(join(pictures, 'rested'));

function setupTest() {
  const folder = createTempDir('vers-window-').path;
  const save = join(folder, 'save');
  const processes = createAppProcesses(folder);
  const site = startReleaseSite(unpacked.archive, unpacked.build);
  const tracker = startReportSite();

  registerTestCleanup(() => site.stop());
  registerTestCleanup(() => tracker.stop());

  // An app that a failed test leaves open takes the next test's start for a second one. Windows lets
  // go of a program's files a moment after it has ended.
  registerTestCleanup(async () => {
    await processes.kill(/vers-/u);
    await processes.waitUntilClosed();

    await waitFor(() => {
      rmSync(folder, { recursive: true, force: true });
    });
  });

  cpSync(unpacked.folder, join(folder, 'vers'), { recursive: true });
  mkdirSync(save);

  // A host with no graphics card draws the map on its processor. On Windows that slows half an hour
  // of away play from 5 seconds to over 30.
  createFolderSettings(save).write('vers-scene', 'off');

  const env = {
    ...process.env,
    VERS_SAVE_FOLDER: save,
    VERS_RELEASES_URL: site.url,
    VERS_SENTRY_DSN: tracker.dsn,

    // the web view's own files, on Linux
    XDG_DATA_HOME: join(folder, 'data'),
  };

  const first = join(folder, 'vers', unpacked.window);

  const open = async (app = first) => {
    const opened = await openWindow({ app, env });

    return { ...opened, stop: registerTestCleanup(() => opened.stop()) };
  };

  return {
    processes,
    open,
    reports: tracker.reports,
    newerApp: join(save, 'builds', String(unpacked.build), 'vers', unpacked.window),
    writePicture: (window: Awaited<ReturnType<typeof open>>, name: string) =>
      window.writePicture(join(pictures, `${process.platform}-${name}.png`)),

    // the app is now an older build than the one that the site has
    makeOld: () => {
      writeFileSync(join(folder, 'vers/build.txt'), '1');
    },
    openAgain: () => Bun.spawn([first], { env, stdout: 'inherit', stderr: 'inherit' }).exited,

    // of an account, which is what a new app plays
    damageSave: () => {
      const file = join(save, 'account/play.db');

      mkdirSync(join(save, 'account'));
      writeFileSync(file, 'no database has this text in it, whatever its size is');

      return () => {
        rmSync(file);
      };
    },

    // an avatar in the middle of a run
    writeFightingSave: () =>
      $`bun ${join(import.meta.dir, '../src/bin/write-fighting-save.ts')} ${save} 0`.quiet(),

    // an avatar that owns an item and has ended its run
    copyRestedSave: () => {
      cpSync(restedSave, join(folder, 'save'), { recursive: true });
    },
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

// only on Windows does the window's end wait for another program
test.skipIf(process.platform !== 'win32')('it closes while its web view hangs', async () => {
  const ctx = setupTest();

  const opened = await ctx.open();

  await opened.waitForText(/Play completely offline/iu);

  const endWebView = await freezeWebView();

  registerTestCleanup(endWebView);

  await opened.close();

  // it names each program that still runs
  await ctx.processes.waitUntilClosed();
});

test('it keeps the skill that the player chose through the death of its program', async () => {
  const ctx = setupTest();

  ctx.copyRestedSave();

  const first = await ctx.open();

  await first.press('Avatar');
  await first.press('Choose Heavy swing');

  const chosen = await first.waitForText(/Heavy swing\s+.+\s+.+ attack time\s+Chosen/iu);

  await ctx.writePicture(first, 'choice');
  await ctx.processes.waitUntilRuns(/vers-program/u);
  await ctx.processes.kill(/vers-program/u);
  await first.close();
  await ctx.processes.waitUntilClosed();
  await first.stop();

  const second = await ctx.open();

  // the game opens its first screen by itself
  await second.waitForText(/Your refuge/u);
  await second.press('Avatar');

  const kept = await second.waitForText(/Heavy swing\s+.+\s+.+ attack time\s+Chosen/iu);

  await ctx.writePicture(second, 'kept');
  await second.close();
  await ctx.processes.waitUntilClosed();

  expect(kept).toBe(chosen);
});

test('it says and reports that a damaged save cannot open, and plays once it is mended', async () => {
  const ctx = setupTest();
  const mend = ctx.damageSave();

  const opened = await ctx.open();

  await opened.waitForText(/Your game didn’t start/u);
  await ctx.writePicture(opened, 'damaged');

  mend();

  await opened.press('Reload');
  await opened.waitForText(/Sign in to play/u);
  await opened.close();
  await ctx.processes.waitUntilClosed();

  expect(ctx.reports[0]).not.toHaveProperty('server_name');

  expect(ctx.reports).toMatchObject([
    {
      environment: 'desktop',
      release: `desktop-${unpacked.build}`,
      exception: { values: [{ type: 'SQLiteError', value: 'file is not a database' }] },
    },
  ]);
});

test('it updates in the middle of a fight, and the newer build fights on', async () => {
  const ctx = setupTest();

  ctx.makeOld();

  await ctx.writeFightingSave();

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
