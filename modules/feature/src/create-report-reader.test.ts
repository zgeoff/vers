import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { oc } from '@orpc/contract';
import { unbuilt } from '@vers/caller';
import { sumFigures } from '@vers/report';
import type { PlayReport, Report } from '@vers/report';
import { z } from 'zod';
import { createAvatarRows } from './create-avatar-rows';
import { createReportReader } from './create-report-reader';
import { listFeature } from './list-feature';
import { clearRemovedFeatures } from './registration/clear-removed-features';
import { startFeatures } from './start-features';
import { wipeRows } from './tables/wipe-rows';
import { openTestFile } from './test-utils/open-test-file';
import type { FeatureCalls } from './types';

function setupTest(path = ':memory:') {
  const opened = openTestFile(path);
  const file = opened.file;

  onTestFinished(file.close);

  const reader = createReportReader(file);

  const counter = (id: string, failAt?: number) =>
    reader.register({
      id,
      figures: [],
      rowSchema: z.number(),
      onReport(report, avatar) {
        avatar.rows.update(
          'kills',
          (value) => (value ?? 0) + sumFigures(report, 'fight/kills', 'wolf'),
        );

        if (report.number === failAt) {
          throw new Error('stop');
        }
      },
    });

  const kills = (id: string) => createAvatarRows(file, id, 'ada', z.number()).read('kills');
  const avatarID = 'ada';

  const report = (number: number): PlayReport => ({
    avatarID,
    stream: 'play',
    number,
    playedAtMs: 10,
    worn: [
      { itemID: 'sword', class: 'sword' },
      { itemID: 'vest', class: 'body-armour' },
      { itemID: 'copper-ring', class: 'ring' },
      { itemID: 'silver-ring', class: 'ring' },
    ],
    figures: [
      { name: 'fight/kills', subject: 'wolf', amount: 2 },
      { name: 'play/xp', subject: 'trade', amount: 0 },
    ],
  });

  return { reader, counter, kills, report, file, engine: opened.engine };
}

test('it copies a repeated page once and resumes after pruning', () => {
  const ctx = setupTest();
  const deliver = ctx.counter('wolves');
  const page = { kind: 'reports' as const, reports: [ctx.report(1)], last: 1 };

  ctx.reader.copy(0, page, 10);
  ctx.reader.copy(0, page, 10);

  deliver();

  ctx.reader.prune();

  const restarted = createReportReader(ctx.file);

  restarted.copy(1, { kind: 'reports', reports: [ctx.report(2)], last: 2 }, 10);

  deliver();

  expect([ctx.kills('wolves'), restarted.after()]).toStrictEqual([4, 2]);
});

test('it rolls back a batch, isolates the third report and lets another reader finish', () => {
  const ctx = setupTest();
  const failing = ctx.counter('slow', 3);
  const healthy = ctx.counter('fast');

  ctx.reader.copy(
    0,
    {
      kind: 'reports',
      reports: Array.from({ length: 100 }, (_, index) => ctx.report(index + 1)),
      last: 100,
    },
    10,
  );

  failing();
  failing();
  failing();

  const delay = failing();

  healthy();

  ctx.reader.prune();

  const resume = ctx.counter('slow');
  const before = ctx.kills('slow');

  resume();

  expect([delay, before, ctx.kills('slow'), ctx.kills('fast')]).toStrictEqual([1000, 4, 200, 200]);
});

test.each([{ readers: [] }, { readers: ['wolves'] }])(
  'it writes nothing to its file while the game has no new report, with $readers.length readers',
  async (row) => {
    const folder = mkdtempSync(join(tmpdir(), 'reports-'));

    onTestFinished(() => {
      rmSync(folder, { recursive: true });
    });

    const path = join(folder, 'features.db');
    const ctx = setupTest(path);
    const readers = row.readers.map((id) => ctx.counter(id));

    ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

    for (const deliver of readers) {
      deliver();
    }

    ctx.reader.prune();
    ctx.engine.all('PRAGMA wal_checkpoint(TRUNCATE)', []);

    await ctx.reader.poll(
      () => Promise.resolve({ kind: 'reports', reports: [], last: 1 }),
      () => 20,
    );

    for (const deliver of readers) {
      deliver();
    }

    ctx.reader.prune();

    expect(statSync(`${path}-wal`).size).toBe(0);
  },
);

test('it keeps no report that nobody reads, also after the avatars were wiped', () => {
  const ctx = setupTest();
  const page = { kind: 'reports' as const, reports: [ctx.report(1)], last: 1 };

  ctx.reader.copy(0, page, 10);

  wipeRows(ctx.engine.all);

  ctx.reader.copy(0, page, 10);
  ctx.reader.prune();

  expect(ctx.engine.all('SELECT position FROM feature_reports', [])).toStrictEqual([]);
});

test('it sends reports to every other feature, with the time and gear of the fight behind each', () => {
  const ctx = setupTest();
  const received: Array<Report> = [];

  // a fight from before the feature, so its own numbers differ from the fights'
  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  // a feature may send only figures under its own name, and the list has none of a test's
  const sending = ctx.reader.register({
    id: 'fight',
    figures: ['fight/kills'],
    rowSchema: z.number(),
    onReport(_report, avatar) {
      avatar.sendReport([{ name: 'fight/kills', subject: 'finished', amount: 1 }]);
    },
  });

  const reading = ctx.reader.register({
    id: 'board',
    figures: [],
    rowSchema: z.number(),
    onReport(report) {
      received.push(report);
    },
  });

  const sword = [{ itemID: 'sword', class: 'sword' }] as const;
  const reports = [ctx.report(2), { ...ctx.report(3), playedAtMs: 20, worn: sword }];
  const figures = [{ name: 'fight/kills', subject: 'finished', amount: 1 }];

  ctx.reader.copy(1, { kind: 'reports', reports, last: 3 }, 10);

  sending();
  sending();
  reading();

  expect(received).toStrictEqual([
    ...reports,
    { ...ctx.report(2), stream: 'fight', number: 1, figures },
    { ...ctx.report(3), stream: 'fight', number: 2, playedAtMs: 20, worn: sword, figures },
  ]);
});

test('it removes a sent report once every feature has passed it', () => {
  const ctx = setupTest();

  const sending = ctx.reader.register({
    id: 'fight',
    figures: ['fight/kills'],
    rowSchema: z.number(),
    onReport(_report, avatar) {
      avatar.sendReport([{ name: 'fight/kills', subject: 'finished', amount: 1 }]);
    },
  });

  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  sending();
  sending();

  ctx.reader.prune();

  expect(ctx.engine.all('SELECT position FROM feature_reports', [])).toStrictEqual([]);
});

test('it keeps no report of its own from a pass that failed', () => {
  const ctx = setupTest();

  const sending = ctx.reader.register({
    id: 'fight',
    figures: ['fight/kills'],
    rowSchema: z.number(),
    onReport(_report, avatar) {
      avatar.sendReport([{ name: 'fight/kills', subject: 'finished', amount: 1 }]);
      throw new Error('stop');
    },
  });

  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  sending();

  expect(ctx.reader.readBacklog()).toStrictEqual([{ reader: 'fight', pending: 1, oldest: 10 }]);
});

test('it stops at a figure that the feature never declared', () => {
  const ctx = setupTest();

  const sending = ctx.reader.register({
    id: 'fight',
    figures: [],
    rowSchema: z.number(),
    onReport(_report, avatar) {
      avatar.sendReport([{ name: 'fight/kills', subject: 'finished', amount: 1 }]);
    },
  });

  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  expect([sending(), sending()]).toStrictEqual([0, 1000]);
});

test('it reads past the figure of a feature that has since gone', () => {
  const ctx = setupTest();
  const deliver = ctx.counter('wolves');

  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  ctx.engine.all(
    "UPDATE feature_reports SET stream = 'gone', report = replace(report, 'play/xp', 'gone/won')",
    [],
  );

  deliver();

  expect(ctx.kills('wolves')).toBe(2);
});

test('it looks again soon after it has read every report', () => {
  const ctx = setupTest();
  const deliver = ctx.counter('wolves');

  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  expect([deliver(), deliver()]).toStrictEqual([250, 250]);
});

test('it refuses a skipped number without advancing either cursor', () => {
  const ctx = setupTest();
  const deliver = ctx.counter('wolves');

  expect(() => {
    ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1), ctx.report(3)], last: 2 }, 10);
  }).toThrow();

  deliver();

  expect([ctx.reader.after(), ctx.kills('wolves')]).toStrictEqual([0, null]);
});

test('it refuses a cursor past the page', () => {
  const ctx = setupTest();

  expect(() => {
    ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 2 }, 10);
  }).toThrow();

  expect(ctx.reader.after()).toBe(0);
});

test('it starts new readers after existing reports', () => {
  const ctx = setupTest();

  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  const deliver = ctx.counter('late');

  deliver();

  expect(ctx.kills('late')).toBeNull();
});

test('it backs off on unknown and resumes from the last copied position', async () => {
  const ctx = setupTest();
  const reply = { kind: 'unknown' as const };
  const unknown = () => Promise.resolve(reply);
  const time = 10;
  const now = () => time;

  const first = await ctx.reader.poll(unknown, now);
  const second = await ctx.reader.poll(unknown, now);

  const copied = await ctx.reader.poll((after, limit) => {
    expect([after, limit]).toStrictEqual([0, 500]);

    return Promise.resolve({ kind: 'reports', reports: [ctx.report(1)], last: 1 });
  }, now);

  const reset = await ctx.reader.poll(unknown, now);

  expect([first, second, copied, reset, ctx.reader.after()]).toStrictEqual([
    1000, 2000, 1000, 1000, 1,
  ]);
});

test('it asks again after the time that it was given', async () => {
  const ctx = setupTest();
  const reader = createReportReader(ctx.file, 100);

  const delay = await reader.poll(
    () => Promise.resolve({ kind: 'reports', reports: [], last: 0 }),
    () => 10,
  );

  expect(delay).toBe(100);
});

test('it refuses duplicate XP before saving a partial page', () => {
  const ctx = setupTest();
  const second = ctx.report(2);
  const invalid = { ...second, figures: [...second.figures, ...second.figures] };

  expect(() => {
    ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1), invalid], last: 2 }, 10);
  }).toThrow();

  expect(ctx.reader.after()).toBe(0);
});

test('it measures backlog per reader and keeps the oldest unread report through pruning', () => {
  const ctx = setupTest();
  const fast = ctx.counter('fast');

  ctx.counter('slow');
  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  fast();

  ctx.reader.prune();

  expect(ctx.reader.readBacklog()).toStrictEqual([
    { reader: 'fast', pending: 0, oldest: null },
    { reader: 'slow', pending: 1, oldest: 10 },
  ]);
});

test('it isolates two avatars numbered from one on the same page', () => {
  const ctx = setupTest();
  const deliver = ctx.counter('wolves');
  const reports = [ctx.report(1), { ...ctx.report(1), avatarID: 'bo' }, ctx.report(2)];

  ctx.reader.copy(0, { kind: 'reports', reports, last: 3 }, 10);

  deliver();

  const other = createAvatarRows(ctx.file, 'wolves', 'bo', z.number());

  expect([ctx.kills('wolves'), other.read('kills')]).toStrictEqual([4, 2]);
});

test('it retries the same failed report with increasing delay and no partial writes', () => {
  const ctx = setupTest();
  const deliver = ctx.counter('wolves', 1);

  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  expect([deliver(), deliver(), deliver(), ctx.kills('wolves')]).toStrictEqual([
    0,
    1000,
    2000,
    null,
  ]);
});

test('it delivers through the listed instance and drains an in-flight poll before closing', async () => {
  const opened = openTestFile();
  const received = Promise.withResolvers<string>();
  const started = Promise.withResolvers<void>();
  const page = Promise.withResolvers<{ kind: 'reports'; reports: []; last: number }>();

  const feature = listFeature('wolves', () => ({
    id: 'wolves',
    contract: {},
    calls: {},
    rowSchema: z.number(),
    figures: [],
    faucetPerDay: [],
    onReport(report) {
      received.resolve(report.avatarID);
    },
  }));

  const service = await startFeatures({
    file: opened.file,
    features: [feature],
    link: { open: () => Promise.resolve({ stop: () => Promise.resolve() }) },
    clock: { now: () => 10 },
    reportError: () => {},
    game: {
      readCompletion: unbuilt,
      readItemContent: unbuilt,
      openAvatarLedger: unbuilt,
      readAccountID: unbuilt,
      readAvatarID: unbuilt,
      openLedger: () => ({
        submit: unbuilt,
        readItems: unbuilt,
        listHolds: unbuilt,
        readHold: unbuilt,
      }),
      readReports: (after) => {
        if (after === 0) {
          return Promise.resolve({
            kind: 'reports',
            last: 1,
            reports: [
              {
                avatarID: 'ada',
                number: 1,
                playedAtMs: 10,
                stream: 'play',
                worn: [],
                figures: [{ name: 'play/xp', subject: 'trade', amount: 1 }],
              },
            ],
          });
        }

        started.resolve();

        return page.promise;
      },
    },
  });

  try {
    await started.promise;

    const avatarID = await received.promise;

    expect(avatarID).toBe('ada');
  } finally {
    const stopped = service.stop();

    page.resolve({ kind: 'reports', reports: [], last: 1 });

    await stopped;
  }
});

test('it retains an unlisted reader until durable retirement', () => {
  const ctx = setupTest();

  ctx.counter('former');
  ctx.counter('active');
  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  const restarted = createReportReader(ctx.file);

  const run = restarted.register({
    id: 'active',
    figures: [],
    rowSchema: z.number(),
    onReport(report, avatar) {
      avatar.rows.update('kills', () => report.number);
    },
  });

  restarted.prune();

  run();

  expect(ctx.kills('active')).toBe(1);

  restarted.prune();

  expect(restarted.readBacklog()).toContainEqual(
    expect.objectContaining({ reader: 'former', pending: 1 }),
  );
});

test('it retains unread reports while a listed feature has no handler', () => {
  const ctx = setupTest();
  const first = ctx.counter('wolves');

  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  first();

  ctx.reader.prune();

  const paused = createReportReader(ctx.file);

  paused.copy(1, { kind: 'reports', reports: [ctx.report(2)], last: 2 }, 20);
  paused.prune();

  expect(paused.readBacklog()).toMatchObject([{ reader: 'wolves', pending: 1 }]);
  expect(paused.after()).toBe(2);

  const resumed = ctx.counter('wolves');

  resumed();
  resumed();

  expect(ctx.kills('wolves')).toBe(4);
});

test('it releases unread reports once their reader is removed', () => {
  const ctx = setupTest();

  ctx.counter('gone');
  ctx.reader.copy(0, { kind: 'reports', reports: [ctx.report(1)], last: 1 }, 10);

  clearRemovedFeatures(ctx.file, { gone: 1 });

  const restarted = createReportReader(ctx.file);

  restarted.prune();

  expect(restarted.readBacklog()).toStrictEqual([]);
  expect(restarted.after()).toBe(1);
});

test('it starts while the game is away, and answers a call as unknown', async () => {
  const opened = openTestFile();
  let cleanup: () => void | Promise<void> = opened.file.close;

  onTestFinished(() => cleanup());

  const linked = Promise.withResolvers<FeatureCalls>();

  const feature = listFeature('wolves', () => ({
    id: 'wolves',
    contract: { count: oc.input(z.null()).output(z.number()) },
    calls: { count: () => Promise.resolve(1) },
    rowSchema: z.number(),
    figures: [],
    faucetPerDay: [],
  }));

  const service = await startFeatures({
    file: opened.file,
    features: [feature],
    link: {
      open(calls) {
        linked.resolve(calls);

        return Promise.resolve({ stop: () => Promise.resolve() });
      },
    },
    clock: { now: () => 10 },
    reportError: () => {},
    game: {
      readCompletion: unbuilt,
      readItemContent: unbuilt,
      openAvatarLedger: unbuilt,
      openLedger: () => ({
        submit: unbuilt,
        readItems: unbuilt,
        listHolds: unbuilt,
        readHold: unbuilt,
      }),
      readReports: () => Promise.resolve({ kind: 'unknown' }),
      readAccountID: () => Promise.resolve({ kind: 'unknown' }),
      readAvatarID: unbuilt,
    },
  });

  cleanup = () => service.stop();

  const calls = await linked.promise;

  const answer = await calls.call(
    { accountID: 'one', sessionID: null },
    { feature: 'wolves', name: 'count', avatarID: 'ada', input: null },
  );

  expect(answer).toStrictEqual({ kind: 'unknown' });
});
