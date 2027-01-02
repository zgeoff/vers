import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createFolderBuilds } from '@vers/device-desktop';
import { ignoreRejection } from '@zgeoff/std';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createTempDir } from '@zgeoff/testing/fs';
import { createUpdates } from './create-updates';

function setupTest() {
  const folder = join(createTempDir('vers-updates').path, 'builds');

  const site = new Map<string, string>();

  const asked: Array<string> = [];
  const faults: Array<unknown> = [];
  const ready: Array<string> = [];

  return {
    folder,
    asked,
    faults,
    ready,
    site,

    // the site's newest release, whose Linux file holds the text
    release: (build: number, text: string) => {
      const sha256 = createHash('sha256').update(text).digest('hex');
      const file = { name: 'vers-linux.tar.gz', sha256 };

      site.set(
        '/latest/download/desktop.json',
        JSON.stringify({ build, files: { linux: file, windows: file } }),
      );

      site.set(`/download/desktop-${build}/vers-linux.tar.gz`, text);
    },
    updates: createUpdates({
      build: 5,
      builds: createFolderBuilds(folder, 5),
      releases: 'https://releases.test',
      system: 'linux',
      send: (request) => {
        const path = new URL(request.url).pathname;

        asked.push(path);

        const text = site.get(path);

        return Promise.resolve(new Response(text, { status: text === undefined ? 404 : 200 }));
      },
      unpack: (archive, target) => writeFile(join(target, 'vers-desktop'), archive),
      clock: createFakeClock(),
      recordFault: (fault) => {
        faults.push(fault);
      },
      onReady: () => {
        ready.push('ready');
      },
    }),
  };
}

test('it installs a newer build for the next start', async () => {
  const ctx = setupTest();

  ctx.release(6, 'the newer app');

  const isInstalled = await ctx.updates.install();

  expect({
    isInstalled,
    isChosen: ctx.updates.isChosen(),
    ready: ctx.ready,
    chosen: readFileSync(join(ctx.folder, 'current.txt'), 'utf8'),
    files: readdirSync(join(ctx.folder, '6')),
    app: readFileSync(join(ctx.folder, '6/vers-desktop'), 'utf8'),
  }).toStrictEqual({
    isInstalled: true,
    isChosen: true,
    ready: ['ready'],
    chosen: '6',
    files: ['vers-desktop'],
    app: 'the newer app',
  });
});

test('it stays on the newest build', async () => {
  const ctx = setupTest();

  ctx.release(5, 'the same app');

  const isInstalled = await ctx.updates.install();

  expect({ isInstalled, isChosen: ctx.updates.isChosen(), ready: ctx.ready }).toStrictEqual({
    isInstalled: false,
    isChosen: false,
    ready: [],
  });
});

test('it reports a download that is not the file of its release, and keeps none of it', async () => {
  const ctx = setupTest();

  ctx.release(6, 'the newer app');
  ctx.site.set('/download/desktop-6/vers-linux.tar.gz', 'half of the app');

  const isInstalled = await ctx.updates.install();

  expect([isInstalled, existsSync(ctx.folder), ctx.faults]).toStrictEqual([
    false,
    false,
    [expect.any(Error)],
  ]);
});

test('it stays quiet before the first release', async () => {
  const ctx = setupTest();

  const isInstalled = await ctx.updates.install();

  expect([isInstalled, ctx.faults]).toStrictEqual([false, []]);
});

test('it offers a build that an earlier run downloaded before the site has answered', () => {
  const ctx = setupTest();

  mkdirSync(join(ctx.folder, '7'), { recursive: true });
  ignoreRejection(ctx.updates.watch(), 'It looks for builds until the process ends');

  expect(ctx.ready).toStrictEqual(['ready']);
});

test('it installs a build that an earlier run downloaded, with no connection', async () => {
  const ctx = setupTest();

  mkdirSync(join(ctx.folder, '7'), { recursive: true });

  const isInstalled = await ctx.updates.install();

  expect([isInstalled, ctx.asked]).toStrictEqual([true, []]);
});
