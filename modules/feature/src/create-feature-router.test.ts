import { expect, expectTypeOf, onTestFinished, test } from 'bun:test';
import { oc } from '@orpc/contract';
import { NoReplyError, unbuilt } from '@vers/caller';
import { z } from 'zod';
import { createAvatarRows } from './create-avatar-rows';
import { createFeatureRouter } from './create-feature-router';
import { listFeature, listOnlineFeature } from './list-feature';
import { openTestFile } from './test-utils/open-test-file';
import type { Feature, FeatureDeps, OnlineFeature } from './types';

function setupTest(fault?: 'output' | 'no-reply' | 'refused') {
  const opened = openTestFile();

  onTestFinished(opened.file.close);

  const lookups: Array<ReadonlyArray<string>> = [];
  const output = z.number().refine(() => fault !== 'output');
  const contract = { add: oc.input(z.number()).output(output) };

  const planted = listFeature('counter', (): Feature<'counter', number, typeof contract> => ({
    id: 'counter',
    contract,
    rowSchema: z.number().nonnegative(),
    faucetPerDay: [],
    figures: [],
    calls: {
      add: async (player, amount) => {
        const offer = await player.readCompletion('offer');

        if (offer.kind === 'unknown') {
          return 0;
        }

        player.rows.update('counter', (value) => (value ?? 0) + amount);
        player.rows.updateAll((value) => value + 1);

        return player.rows.read('counter') ?? 0;
      },
    },
  }));

  const finderContract = { probe: oc.input(z.string()).output(z.string()) };

  const finder = listOnlineFeature(
    'finder',
    (deps): OnlineFeature<'finder', number, typeof finderContract> => ({
      id: 'finder',
      contract: finderContract,
      rowSchema: z.number(),
      faucetPerDay: [],
      figures: [],
      calls: {
        probe: async (_player, name) => {
          const found = await deps.readAvatarID(name);

          return found.kind === 'found' ? found.avatarID : found.kind;
        },
      },
    }),
  );

  const router = createFeatureRouter({
    file: opened.file,
    features: [planted, finder],
    clock: { now: () => 10 },
    game: {
      readAccountID: () => {
        if (fault === 'no-reply') {
          throw new NoReplyError('No reply');
        }

        return Promise.resolve({ kind: 'found', accountID: 'one' });
      },
      readAvatarID: (name) => Promise.resolve({ kind: 'found', avatarID: `${name}-1` }),
      readReports: unbuilt,
      readItemContent: unbuilt,
      readCompletion: (feature, avatarID, key) => {
        lookups.push([feature, avatarID, key]);

        if (fault === 'refused') {
          throw new Error('game refused readCompletion (401)');
        }

        return Promise.resolve({ kind: 'absent' });
      },
      openAvatarLedger: () => ({ readAccount: unbuilt, listGear: unbuilt }),
      openLedger: () => ({
        submit: unbuilt,
        readItems: unbuilt,
        listHolds: unbuilt,
        readHold: unbuilt,
      }),
    },
  });

  return {
    opened,
    lookups,
    router,
    player: { accountID: 'one', sessionID: null },
    sent: { feature: 'counter', name: 'add', avatarID: 'ada', input: 2 },
  };
}

test('it keeps the offer pending when the game refuses the receipt lookup', async () => {
  const ctx = setupTest('refused');

  const reply = await ctx.router.call(ctx.player, ctx.sent);

  expect(reply).toStrictEqual({ kind: 'answered', answer: 0 });
});

test('it binds receipt reads to the feature and avatar checked before the lookup', async () => {
  const ctx = setupTest();
  const pending = ctx.router.call(ctx.player, ctx.sent);

  ctx.sent.avatarID = 'bo';
  ctx.sent.feature = 'other';

  await pending;

  expect(ctx.lookups).toStrictEqual([['counter', 'ada', 'offer']]);
});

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

test('it gives shared rows to the calls of a feature that runs on the server alone', () => {
  const contract = { add: oc.input(z.number()).output(z.number()) };

  type Player<Listed extends { readonly calls: { readonly add: (...args: never) => unknown } }> =
    Parameters<Listed['calls']['add']>[0];

  expectTypeOf<Player<OnlineFeature<'counter', number, typeof contract>>>().toHaveProperty(
    'shared',
  );

  expectTypeOf<Player<Feature<'counter', number, typeof contract>>>().not.toHaveProperty('shared');
});

test('it has the game find an avatar by its name for a feature that needs other players', async () => {
  const ctx = setupTest();

  const answer = await ctx.router.call(ctx.player, {
    feature: 'finder',
    name: 'probe',
    avatarID: 'ada',
    input: 'bo',
  });

  expect(answer).toStrictEqual({ kind: 'answered', answer: 'bo-1' });
});

test('it lets no completely offline feature look for another avatar', () => {
  type OnlineParts = Parameters<Parameters<typeof listOnlineFeature>[1]>[0];

  type SoloParts = Parameters<Parameters<typeof listFeature>[1]>[0];

  expectTypeOf<OnlineParts>().toHaveProperty('readAvatarID');
  expectTypeOf<SoloParts>().not.toHaveProperty('readAvatarID');
});

test('it lets two players change one shared row, apart from the rows of each', async () => {
  const file = openTestFile().file;

  onTestFinished(file.close);

  const contract = { add: oc.input(z.number()).output(z.array(z.number().nullable())) };

  const planted = listOnlineFeature(
    'counter',
    (): OnlineFeature<'counter', number, typeof contract> => ({
      id: 'counter',
      contract,
      rowSchema: z.number(),
      faucetPerDay: [],
      figures: [],
      calls: {
        add: (player, amount) => {
          player.shared.update('total', (total) => (total ?? 0) + amount);

          return Promise.resolve([player.shared.read('total'), player.rows.read('total')]);
        },
      },
    }),
  );

  const ledger = { submit: unbuilt, readItems: unbuilt, listHolds: unbuilt, readHold: unbuilt };

  const instance = planted.create(
    { ledger, clock: { now: () => 10 }, readItemContent: unbuilt, readAvatarID: unbuilt },
    file,
  );

  const add = (avatarID: string, input: number) =>
    instance.serve(
      { accountID: avatarID, sessionID: null },
      { feature: 'counter', name: 'add', avatarID, input },
      { readAccount: unbuilt, listGear: unbuilt },
      unbuilt,
    );

  await add('ada', 2);

  const answer = await add('bo', 3);

  expect(answer).toStrictEqual({ kind: 'answered', answer: [5, null] });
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

  ctx.opened.engine.all('INSERT INTO feature_rows (feature, avatar_id, id, row) VALUES (?,?,?,?)', [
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
