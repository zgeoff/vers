import { expect, onTestFinished, test } from 'bun:test';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFolderSavedName } from '@vers/device-desktop';
import { importRules } from '@vers/scripts/import-rules';
import { openBunEngine } from '@vers/sqlite-bun';
import { systemClock } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { createWakes } from './app-calls/create-wakes';
import { startOfflinePlay } from './start-offline-play';

function setupTest() {
  const folder = createTempDir('vers-offline').path;
  const name = createFolderSavedName(folder).open();

  return {
    gameFile: join(folder, name, 'game.db'),
    start: async () => {
      const troubles: Array<string | null> = [];
      const faults: Array<unknown> = [];

      const running = await startOfflinePlay({
        clock: systemClock,
        folder,
        importRules,
        openEngine: openBunEngine,
        wakes: createWakes(),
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

test('it says that a damaged game cannot play, and asks for another run', async () => {
  const ctx = setupTest();

  writeFileSync(ctx.gameFile, 'no database has this text in it, whatever its size is');

  const started = await ctx.start();

  await waitFor(() => {
    expect(started.troubles.at(-1)).toBe('failed');
  });

  expect(started.running.isOver()).toBeTrue();
  expect(started.faults).not.toBeEmpty();
});

test('it plays once the damage is gone', async () => {
  const ctx = setupTest();

  writeFileSync(ctx.gameFile, 'no database has this text in it, whatever its size is');

  const broken = await ctx.start();

  await waitFor(() => {
    expect(broken.troubles.at(-1)).toBe('failed');
  });

  rmSync(ctx.gameFile);

  const next = await ctx.start();
  const play = await next.running.play;

  onTestFinished(play.stop);

  expect([next.troubles.at(-1), next.running.isOver()]).toStrictEqual([null, false]);
});
