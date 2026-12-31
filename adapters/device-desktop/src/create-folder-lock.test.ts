import { expect, mock, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBunEngine } from '@vers/sqlite-bun';
import { waitFor } from '@zgeoff/testing';
import { createFolderLock } from './create-folder-lock';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'lock-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const open = () => {
    const engine = openBunEngine(join(folder, 'lock.db'));

    onTestFinished(engine.close);

    return createFolderLock(engine, {
      sleep: () =>
        new Promise((resolve) => {
          setImmediate(resolve);
        }),
    });
  };

  return { first: open(), second: open(), signal: new AbortController().signal };
}

test('it makes a second program wait, and lets it play once the first one stops', async () => {
  const ctx = setupTest();
  const stopFirst = Promise.withResolvers<void>();
  const events: Array<string> = [];

  const first = ctx.first.runAsWriter(
    ctx.signal,
    () => {
      events.push('first plays');

      return stopFirst.promise;
    },
    () => {
      events.push('first waits');
    },
  );

  const second = ctx.second.runAsWriter(
    ctx.signal,
    () => {
      events.push('second plays');

      return Promise.resolve();
    },
    () => {
      events.push('second waits');
    },
  );

  await waitFor(() => {
    expect(events).toContain('second waits');
  });

  events.push('first stops');
  stopFirst.resolve();

  await Promise.all([first, second]);

  expect(events).toStrictEqual(['first plays', 'second waits', 'first stops', 'second plays']);
});

test('it stops waiting for the lock when it is told to stop', async () => {
  const ctx = setupTest();
  const stopFirst = Promise.withResolvers<void>();

  const stopping = new AbortController();

  const events: Array<string> = [];

  const first = ctx.first.runAsWriter(
    ctx.signal,
    () => stopFirst.promise,
    () => {},
  );

  await ctx.second.runAsWriter(
    stopping.signal,
    () => {
      events.push('second plays');

      return Promise.resolve();
    },
    () => {
      stopping.abort();
    },
  );

  stopFirst.resolve();

  await first;

  expect(events).toStrictEqual([]);
});

test('it frees the lock when its run fails', async () => {
  const ctx = setupTest();
  const events: Array<string> = [];

  const failed = ctx.first.runAsWriter(
    ctx.signal,
    () => Promise.reject(new Error('stopped')),
    () => {},
  );

  await expect(failed).rejects.toThrow('stopped');

  await ctx.second.runAsWriter(
    ctx.signal,
    () => {
      events.push('second plays');

      return Promise.resolve();
    },
    () => {
      events.push('second waits');
    },
  );

  expect(events).toStrictEqual(['second plays']);
});

test('it runs a task only while nobody plays from the folder, and never waits', async () => {
  const ctx = setupTest();
  const stopFirst = Promise.withResolvers<void>();
  const run = mock(() => Promise.resolve());

  const first = ctx.first.runAsWriter(
    ctx.signal,
    () => stopFirst.promise,
    () => {},
  );

  const whilePlaying = [await ctx.first.runIfFree(run), await ctx.second.runIfFree(run)];

  stopFirst.resolve();

  await first;

  const afterwards = await ctx.second.runIfFree(run);

  expect({ whilePlaying, afterwards }).toStrictEqual({
    whilePlaying: [false, false],
    afterwards: true,
  });

  expect(run).toHaveBeenCalledTimes(1);
});
