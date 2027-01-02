import { expect, onTestFinished, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import { buildChains, buildContent } from '@vers/rules/fixtures';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { createInMemoryLogs } from '@vers/test-utils/bun';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { startGame } from './start-game';
import { gameShape } from './tables';
import type { ChainsAnswer, GameCalls } from './types';

async function setupTest() {
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  invariant(opened.kind === 'opened');

  const replies: Array<ChainsAnswer> = [];
  const faults: Array<unknown> = [];
  const timers: Array<() => void> = [];
  const linked = Promise.withResolvers<GameCalls>();

  const game = await startGame({
    link: {
      open: (calls) => {
        linked.resolve(calls);

        return Promise.resolve({ stop: () => Promise.resolve() });
      },
    },
    file: opened.file,
    keys: { readCraftKey: unbuilt, readNodeKey: unbuilt, readStageKey: unbuilt },
    replay: {
      play: unbuilt,
      playChains: () => {
        const reply = replies.shift();

        return reply ? Promise.resolve(reply) : Promise.reject(new Error('the connection broke'));
      },
      fightsAtOnce: 1,
    },
    signer: { isSigned: unbuilt },
    limits: { giver: [{ name: 'wolf-hunt', amount: 1 }] },
    retired: ['market'],
    dayLimitMs: null,
    clock: {
      now: () => 42,
      schedule: (fire) => {
        timers.push(fire);

        return () => {};
      },
    },
    random: (size) => crypto.getRandomValues(new Uint8Array(size)),
    reportError: (error) => {
      faults.push(error);
    },
  });

  onTestFinished(() => game.stop());

  const calls = await linked.promise;

  const chains = buildChains().map((input) => ({ input, result: [] }));

  const addVersion = (document = buildContent()) =>
    game.addVersion({
      checkedAgainst: null,
      rulesFile: {
        hash: 'first',
        source: 'source of first',
        results: { shape: 1, lowestAppNumber: 2, chains, lastStates: {} },
      },
      content: { kind: 'released', document },
    });

  const fireTimers = () => {
    for (const fire of timers.splice(0)) {
      fire();
    }
  };

  return { addVersion, calls, faults, fireTimers, replies };
}

test('it lets a removed feature read its holds, so the kit can give them back', async () => {
  const ctx = await setupTest();
  const holds = await ctx.calls.services.openLedger('market').listHolds(null);

  expect(holds).toStrictEqual([]);
});

test.each([
  {
    name: 'finds a chain that differs',
    later: [{ kind: 'differs', chain: 'win' }],
    message: 'A new rules version differs on win',
  },
  { name: 'fails', later: [], message: 'the connection broke' },
] as const)('it logs and reports when the retry of a new version $name', async (row) => {
  const ctx = await setupTest();

  const logs = createInMemoryLogs({ lowestLevel: 'error' });

  ctx.replies.push({ kind: 'unknown' }, ...row.later);

  const first = await ctx.addVersion();

  ctx.fireTimers();

  await waitFor(() => {
    expect(ctx.faults).toHaveLength(1);
  });

  expect({ first, faults: ctx.faults }).toStrictEqual({
    first: { kind: 'not-checked' },
    faults: [new Error(row.message)],
  });

  expect(logs.records.map((record) => record.properties)).toStrictEqual([
    { error: new Error(row.message) },
  ]);
});

test('it gives a feature the live items and recipes, and no older ones', async () => {
  const ctx = await setupTest();

  const content = buildContent();

  ctx.replies.push({ kind: 'match' }, { kind: 'match' });

  await ctx.addVersion();

  const craft = {
    name: 'smith/edge',
    title: 'Edge',
    fits: ['sword'],
    price: [{ name: 'wolf-claw', amount: 5 }],
    change: { kind: 'add' as const, affixes: ['sturdy'] },
  };

  await ctx.addVersion({ ...content, items: { ...content.items, crafts: [craft] } });

  const items = await ctx.calls.services.readItemContent();

  expect(items).toStrictEqual({ ...content.items, crafts: [craft] });
});

test('it tells the device of a mark with the ID that the ledger gave it', async () => {
  const ctx = await setupTest();

  const content = buildContent();

  ctx.replies.push({ kind: 'match' });

  await ctx.addVersion({
    ...content,
    counted: [
      ...content.counted,
      { name: 'wolf-head', title: 'Head', trades: false, most: 1 },
      { name: 'wolf-hunt', title: 'Hunt', trades: false, most: 1 },
    ],
    drops: [
      {
        enemy: 'wolf',
        gives: [
          { kind: 'count', name: 'wolf-head', needs: 'wolf-hunt', least: 1, most: 1, chance: 1 },
        ],
      },
    ],
  });

  const player = { accountID: 'ada', sessionID: null };
  const players = ctx.calls.players;

  const made = await players.createAvatar(player, { requestID: 'one', name: 'Sage', way: 'trade' });

  invariant(made.kind === 'created');

  const avatarID = made.avatar.avatarID;

  const ticket = await players.createSignInNumber(player);

  await players.takeDevice(player, { ...ticket, deviceID: 'laptop', histories: [] });

  const given = await ctx.calls.services.openLedger('giver').submit({
    key: 'take',
    consents: [],
    moves: [
      {
        kind: 'give',
        from: { kind: 'faucet', reason: 'took the hunt' },
        to: { kind: 'avatar', avatarID },
        goods: { items: [], counts: [{ name: 'wolf-hunt', amount: 1 }] },
      },
    ],
  });

  const goods = await players.readGoods(player, { avatarID, afterID: null });

  const opened = await players.openAvatar(player, {
    avatarID,
    deviceID: 'laptop',
    unsentIDs: [],
  });

  invariant(given.kind === 'done' && opened.kind === 'opened');

  const [balance] = goods.account.counts;

  expect(balance?.grantID).toMatch(/^[\da-f]{32}$/u);
  expect(opened.news.marks).toStrictEqual([{ name: 'wolf-hunt', grantID: balance?.grantID ?? '' }]);
});
