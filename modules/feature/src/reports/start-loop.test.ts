import { expect, test } from 'bun:test';
import { createInMemoryLogs } from '@vers/test-utils/bun';
import { waitFor } from '@zgeoff/testing';
import { startLoop } from './start-loop';

test('it reports a loop whose wait has grown to a minute', async () => {
  const reports: Array<unknown> = [];

  const stop = startLoop({
    name: 'play',
    next: () => 60_000,
    reportError: (error) => {
      reports.push(error);
    },
  });

  await stop();

  expect(reports).toStrictEqual([new Error("Reading the game's reports keeps failing: play")]);
});

test('it reports nothing while the waits are short', async () => {
  const reports: Array<unknown> = [];
  const waits = [0, 32_000];

  const stop = startLoop({
    name: 'play',
    next: () => waits.shift() ?? 32_000,
    reportError: (error) => {
      reports.push(error);
    },
  });

  await waitFor(() => {
    expect(waits).toStrictEqual([]);
  });

  await stop();

  expect(reports).toStrictEqual([]);
});

test('it reports the first of a run of failures, and logs each one', async () => {
  const logs = createInMemoryLogs({ lowestLevel: 'error' });
  const reports: Array<unknown> = [];
  let passes = 0;

  const stop = startLoop({
    name: 'play',
    next: () => {
      passes += 1;
      throw new Error(`pass ${passes}`);
    },
    reportError: (error) => {
      reports.push(error);
    },
  });

  await waitFor(
    () => {
      expect(passes).toBe(2);
    },
    { timeoutMs: 3000 },
  );

  await stop();

  expect(reports).toStrictEqual([new Error('pass 1')]);

  expect(logs.records.map((record) => record.properties)).toStrictEqual([
    { loop: 'play', error: new Error('pass 1') },
    { loop: 'play', error: new Error('pass 2') },
  ]);
});
