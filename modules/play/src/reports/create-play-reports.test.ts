import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { gameShape } from '../tables';
import { createPlayReports } from './create-play-reports';

function setupTest() {
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  assert.ok(opened.kind === 'opened');

  onTestFinished(opened.file.close);

  const reports = createPlayReports(opened.file);

  const add = (number: number, xp: number) => {
    opened.file.run<undefined>((tx) => {
      reports.add(
        tx,
        {
          entry: { role: 'closes', avatarID: 'ada', deviceAtMs: 10 },
          previous: number === 1 ? null : { number: number - 1, playedAtMs: 10 },
          landedAtMs: 10,
          figures: [],
          worn: [
            { itemID: 'sword', class: 'sword' },
            { itemID: 'copper-ring', class: 'ring' },
            { itemID: 'silver-ring', class: 'ring' },
          ],
          account: { economy: 'self-ada' },
          core: { xp },
        },
        12,
      );
    });
  };

  return { reports, add, file: opened.file };
}

test('it pages persisted totals in position order through loss and zero', async () => {
  const ctx = setupTest();

  ctx.add(1, 8);
  ctx.add(2, 5);
  ctx.add(3, 0);

  const first = await ctx.reports.readReports(0, 1);
  const next = await ctx.reports.readReports(first.last, 500);
  const end = await ctx.reports.readReports(next.last, 500);

  expect([first.last, next, end]).toStrictEqual([
    1,
    {
      kind: 'reports',
      last: 3,
      reports: [5, 0].map((amount, index) => ({
        stream: 'play',
        avatarID: 'ada',
        number: index + 2,
        playedAtMs: 10,
        figures: [{ name: 'play/xp', subject: 'self-ada', amount }],
        worn: [
          { itemID: 'sword', class: 'sword' },
          { itemID: 'copper-ring', class: 'ring' },
          { itemID: 'silver-ring', class: 'ring' },
        ],
      })),
    },
    { kind: 'reports', reports: [], last: 3 },
  ]);
});

test('it prunes only acknowledged old reports and refuses a stale copy cursor', async () => {
  const ctx = setupTest();

  ctx.add(1, 8);
  ctx.add(2, 5);

  await ctx.reports.readReports(1, 500);

  ctx.reports.prune(31 * 86_400_000);

  const restart = createPlayReports(ctx.file);

  restart.prune(32 * 86_400_000);

  await expect(restart.readReports(0, 500)).rejects.toThrow();

  const page = await restart.readReports(1, 500);

  expect(page.reports).toHaveLength(1);
});

test.each(
  [
    [{ name: 'play/xp' as const, subject: 'fake', amount: 99 }],
    Array.from({ length: 200 }, (_, index) => ({
      name: 'fight/kills' as const,
      subject: String(index),
      amount: 1,
    })),
  ].map((figures) => ({ figures })),
)('it refuses invalid proof figures before inserting a row %#', async (input) => {
  const ctx = setupTest();

  expect(() => {
    ctx.file.run<undefined>((tx) => {
      ctx.reports.add(
        tx,
        {
          entry: { role: 'closes', avatarID: 'ada', deviceAtMs: 10 },
          previous: null,
          landedAtMs: 10,
          figures: input.figures,
          worn: [],
          account: { economy: 'trade' },
          core: { xp: 0 },
        },
        12,
      );
    });
  }).toThrow();

  const page = await ctx.reports.readReports(0, 500);

  expect(page).toStrictEqual({
    kind: 'reports',
    reports: [],
    last: 0,
  });
});

test('it rejects a position ahead of the game before acknowledging it', async () => {
  const ctx = setupTest();

  ctx.add(1, 8);

  await expect(ctx.reports.readReports(2, 500)).rejects.toThrow();

  ctx.reports.prune(31 * 86_400_000);

  const page = await ctx.reports.readReports(0, 1);

  expect(page.reports).toHaveLength(1);
});

test('it resumes after all saved rows are pruned and keeps the previous time and number', async () => {
  const ctx = setupTest();

  ctx.add(1, 8);

  await ctx.reports.readReports(1, 500);

  ctx.reports.prune(31 * 86_400_000);

  const restart = createPlayReports(ctx.file);

  ctx.file.run<undefined>((tx) => {
    restart.add(
      tx,
      {
        entry: { role: 'closes', avatarID: 'ada', deviceAtMs: 1 },
        previous: { number: 1, playedAtMs: 10 },
        landedAtMs: 10,
        worn: [],
        figures: Array.from({ length: 199 }, (_, index) => ({
          name: 'fight/kills' as const,
          subject: String(index),
          amount: 1,
        })),
        account: { economy: 'self-ada' },
        core: { xp: 0 },
      },
      31 * 86_400_000,
    );
  });

  const page = await restart.readReports(1, 500);

  expect(page).toStrictEqual({
    kind: 'reports',
    last: 2,
    reports: [
      {
        stream: 'play',
        avatarID: 'ada',
        number: 2,
        playedAtMs: 10,
        worn: [],
        figures: [
          ...Array.from({ length: 199 }, (_, index) => ({
            name: 'fight/kills' as const,
            subject: String(index),
            amount: 1,
          })),
          { name: 'play/xp', subject: 'self-ada', amount: 0 },
        ],
      },
    ],
  });
});

test('it rolls back the report when settlement aborts, then reuses the position', async () => {
  const ctx = setupTest();

  expect(() => {
    ctx.file.run<undefined>((tx) => {
      ctx.reports.add(
        tx,
        {
          entry: { role: 'closes', avatarID: 'ada', deviceAtMs: 10 },
          previous: null,
          landedAtMs: 10,
          figures: [],
          worn: [],
          account: { economy: 'trade' },
          core: { xp: 8 },
        },
        12,
      );

      throw new Error('settlement aborted');
    });
  }).toThrow('settlement aborted');

  ctx.add(1, 8);

  const page = await ctx.reports.readReports(0, 500);

  expect([page.last, page.reports.length]).toStrictEqual([1, 1]);
});
