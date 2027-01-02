import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFolderSession, playShape } from '@vers/device-desktop';
import { importRules } from '@vers/scripts/import-rules';
import { openBunEngine } from '@vers/sqlite-bun';
import { systemClock } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { createWakes } from './app-calls/create-wakes';
import { startAccountPlay } from './start-account-play';

function setupTest() {
  const root = createTempDir('vers-account').path;
  const folder = join(root, 'account');

  mkdirSync(folder);

  return {
    playFile: join(folder, 'play.db'),
    start: () => {
      const troubles: Array<string | null> = [];
      const faults: Array<unknown> = [];

      const running = startAccountPlay({
        clock: systemClock,
        folder,
        importRules,
        openEngine: openBunEngine,
        wakes: createWakes(),
        session: createFolderSession(root),
        site: 'https://vers.test',
        send: () => Promise.reject(new TypeError('no connection')),
        sendWithSession: () => Promise.reject(new TypeError('no connection')),
        writeTrouble: (trouble) => {
          troubles.push(trouble);
        },
        recordFault: (fault) => {
          faults.push(fault);
        },
      });

      return { running, troubles, faults };
    },
  };
}

test('it says that a damaged save cannot play, and asks for another run', async () => {
  const ctx = setupTest();

  writeFileSync(ctx.playFile, 'no database has this text in it, whatever its size is');

  const started = ctx.start();

  await waitFor(() => {
    expect(started.troubles).toStrictEqual(['failed']);
  });

  expect(started.running.isOver()).toBeTrue();
  expect(started.faults.map(String)).toStrictEqual(['SQLiteError: file is not a database']);
});

test('it says that a save from a newer version needs that version', async () => {
  const ctx = setupTest();
  const engine = openBunEngine(ctx.playFile);

  engine.all(`PRAGMA application_id=${playShape.applicationID}`, []);
  engine.all('PRAGMA user_version=99', []);
  engine.close();

  const started = ctx.start();

  await waitFor(() => {
    expect(started.troubles).toStrictEqual(['newer']);
  });

  expect([started.running.isOver(), started.faults]).toStrictEqual([true, []]);
});

test('it plays once the damage is gone', async () => {
  const ctx = setupTest();

  writeFileSync(ctx.playFile, 'no database has this text in it, whatever its size is');

  const broken = ctx.start();

  await waitFor(() => {
    expect(broken.troubles).toStrictEqual(['failed']);
  });

  rmSync(ctx.playFile);

  const next = ctx.start();

  const play = await next.running.play;

  onTestFinished(play.stop);

  expect([next.troubles, next.running.isOver()]).toStrictEqual([[], false]);
});
