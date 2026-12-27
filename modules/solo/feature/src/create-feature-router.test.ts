import { expect, expectTypeOf, onTestFinished, test } from 'bun:test';
import { oc } from '@orpc/contract';
import { NoReplyError, unbuilt } from '@vers/caller';
import { openTestFile } from '@vers/sqlite-test';
import { z } from 'zod';
import { createAvatarRows } from './create-avatar-rows';
import { createFeatureRouter } from './create-feature-router';
import { listFeature } from './list-feature';
import type { Feature, FeatureDeps } from './types';

function setupTest(fault?: 'output' | 'no-reply') {
  const opened = openTestFile();

  onTestFinished(opened.file.close);

  opened.engine.all(
    'CREATE TABLE feature_rows(feature TEXT NOT NULL,avatar_id TEXT NOT NULL,id TEXT NOT NULL,row TEXT NOT NULL,PRIMARY KEY(feature,avatar_id,id)) STRICT',
    [],
  );

  const output = z.number().refine(() => fault !== 'output');
  const contract = { add: oc.input(z.number()).output(output) };

  const planted = listFeature('counter', (): Feature<'counter', number, typeof contract> => ({
    id: 'counter',
    contract,
    rowSchema: z.number().nonnegative(),
    faucetPerDay: [],
    figures: [],
    calls: {
      add: (player, amount) => {
        player.rows.update('counter', (value) => (value ?? 0) + amount);
        player.rows.updateAll((value) => value + 1);

        return Promise.resolve(player.rows.read('counter') ?? 0);
      },
    },
  }));

  const router = createFeatureRouter({
    file: opened.file,
    features: [planted],
    clock: { now: () => 10 },
    game: {
      readAccountID: () => {
        if (fault === 'no-reply') {
          throw new NoReplyError('No reply');
        }

        return Promise.resolve({ kind: 'found', accountID: 'one' });
      },
      readReports: unbuilt,
      openAvatarLedger: () => ({ readAccount: unbuilt, listGear: unbuilt }),
      openLedger: () => ({
        submit: unbuilt,
        readItems: unbuilt,
        readPurse: unbuilt,
        listHolds: unbuilt,
        readHold: unbuilt,
      }),
    },
  });

  return {
    opened,
    router,
    player: { accountID: 'one', sessionID: null },
    sent: { feature: 'counter', name: 'add', avatarID: 'ada', input: 2 },
  };
}

test('it persists validated rows per avatar', async () => {
  const ctx = setupTest();

  await ctx.router.call(ctx.player, ctx.sent);
  await ctx.router.call(ctx.player, { ...ctx.sent, avatarID: 'bo' });

  const answer = await ctx.router.call(ctx.player, ctx.sent);

  expect(answer).toStrictEqual({
    kind: 'answered',
    answer: 6,
  });
});

test.each([
  { accountID: 'two', input: 1, kind: 'no-such-avatar' },
  { accountID: 'one', input: 'bad', kind: 'bad-input' },
])('it refuses $kind', async (row) => {
  const ctx = setupTest();

  const answer = await ctx.router.call(
    { ...ctx.player, accountID: row.accountID },
    { ...ctx.sent, input: row.input },
  );

  expect(answer).toStrictEqual({ kind: row.kind });
});

test('it refuses invalid row changes', async () => {
  const ctx = setupTest();

  await expect(ctx.router.call(ctx.player, { ...ctx.sent, input: -1 })).rejects.toThrow();
});

test('it restricts features to their own figures, synchronous reports and public ledger', () => {
  const contract = { add: oc.input(z.number()).output(z.number()) };

  expectTypeOf<'listGear'>().not.toExtend<keyof FeatureDeps['ledger']>();

  expectTypeOf<'other/count'>().not.toExtend<
    Feature<'counter', number, typeof contract>['figures'][number]
  >();

  expectTypeOf<() => Promise<void>>().not.toExtend<
    Feature<'counter', number, typeof contract>['onReport']
  >();
});

test('it refuses calls missing from the registered contract', async () => {
  const ctx = setupTest();

  const result = await ctx.router.call(ctx.player, { ...ctx.sent, name: 'missing' });

  expect(result).toStrictEqual({ kind: 'no-such-call' });
});

test('it requires the folder name and declared calls at compile time', () => {
  const contract = { add: oc.input(z.number()).output(z.number()) };

  type Counter = Feature<'counter', number, typeof contract>;

  expectTypeOf<'other'>().not.toExtend<Counter['id']>();
  expectTypeOf<'buy'>().not.toExtend<keyof Counter['calls']>();
});

test('it throws when the handler returns an invalid answer', async () => {
  const ctx = setupTest('output');

  await expect(ctx.router.call(ctx.player, ctx.sent)).rejects.toThrow();
});

test('it reports unknown when the service has no reply', async () => {
  const ctx = setupTest('no-reply');

  const result = await ctx.router.call(ctx.player, ctx.sent);

  expect(result).toStrictEqual({ kind: 'unknown' });
});

test('it writes the converted output without transforming it a second time', () => {
  const ctx = setupTest();
  const rows = createAvatarRows(ctx.opened.file, 'counter', 'ada', z.string().transform(Number));

  ctx.opened.engine.all('INSERT INTO feature_rows VALUES (?,?,?,?)', [
    'counter',
    'ada',
    'one',
    '"6"',
  ]);

  rows.update('one', (value) => (value ?? 0) + 1);

  expect(rows.read('one')).toBe(7);

  const current = createAvatarRows(
    ctx.opened.file,
    'counter',
    'ada',
    z.number().or(z.string().transform(Number)),
  );

  expect(current.read('one')).toBe(7);

  current.updateAll((value) => value + 1);

  expect(current.read('one')).toBe(8);
});

test('it rolls back an update when the saved row would be unreadable', () => {
  const ctx = setupTest();
  const rows = createAvatarRows(ctx.opened.file, 'counter', 'ada', z.number().positive());

  rows.update('one', () => 2);

  expect(() => {
    rows.update('one', () => -1);
  }).toThrow();

  expect(rows.read('one')).toBe(2);
});
