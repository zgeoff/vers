import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stringifyCanonical } from '@vers/canonical-json';
import { buildEntry, buildStep, hashFact } from '@vers/chain';
import { createLedger } from '@vers/ledger';
import { buildChains, buildContent } from '@vers/rules/fixtures';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { createAvatar, listAvatars, readAvatar } from '../create-avatar';
import { deliver } from '../deliver';
import { revealNodes } from '../delivery/reveal-nodes';
import { createSignInNumber, openAvatar } from '../open-avatar';
import { readRewards } from '../read-rewards';
import { createPlayReports } from '../reports/create-play-reports';
import { takeDevice } from '../sign-in/take-device';
import { play } from '../storage/play';
import { gameShape } from '../tables';
import type { AddVersion, ChainLink, ChainsAnswer, Replay } from '../types';
import { checkVersion } from '../versions/check-version';
import { createVersionAdmission } from '../versions/create-version-admission';
import { createVersionStore } from '../versions/create-version-store';
import { createSettlement } from './create-settlement';

function setupTest() {
  const player = { accountID: 'one', sessionID: 'session' };
  const input = { requestID: 'first', name: 'Karnak', way: 'trade' } as const;
  const clock = { now: () => 42 };
  const content = buildContent();

  const rulesFile = {
    hash: 'fixture',
    source: 'fixture',
    results: {
      shape: 1,
      lowestAppNumber: 1,
      chains: buildChains().map((chain) => ({ input: chain, result: [] })),
      lastStates: {},
    },
  } as const;

  const item = {
    id: 'sword',
    base: 'blade',
    class: 'weapon',
    rarity: 'common',
    slots: 2,
    madeFrom: [],
    baseLines: [{ stat: 'fight/damage', amount: 2000 }],
    affixes: [],
  } as const;

  const root = mkdtempSync(join(tmpdir(), 'vers-payment-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const replies: Array<ChainsAnswer> = [];
  const retries: Array<() => ReturnType<AddVersion>> = [];

  const replay: Replay['play'] = (fight) => {
    assert.ok(fight.rulesFile.hash === rulesFile.hash);

    const entry = fight.entry;
    const settled = fight.settled;

    return Promise.resolve({
      kind: 'proved',
      figures: [],
      worn: entry.role === 'closes' ? [{ itemID: 'sword', class: 'weapon' }] : [],
      drops: entry.role === 'closes' ? [{ kind: 'item', item, needs: null }] : [],
      state: {
        ...settled,
        entryID: entry.id,
        openEntryID: { opens: entry.id, closes: null, other: settled.openEntryID }[entry.role],
        records: [...settled.records, ...entry.stated.puts],
        core: entry.stated.core,
        xp: entry.role === 'closes' ? 9 : 0,
      },
    });
  };

  const open = () => {
    const engine = openBunEngine(join(root, 'game.db'));
    const opened = openFile(engine, gameShape);

    assert.ok(opened.kind === 'opened');

    const file = opened.file;

    const ledger = createLedger(
      file,
      {
        createGrantID: () => 'grant',
        readInUse: () => [],
        readCounted: () => null,
        readCraftKey: () => Promise.resolve({ kind: 'unknown' }),
        findAccountID: () => null,
        isSigned: () => Promise.resolve(false),
        makeCrafted: () => {
          throw new Error('Unexpected craft');
        },
      },
      { limits: {}, retired: [], clock, statNames: ['fight/damage'] },
    );

    const reports = createPlayReports(file);
    const store = createVersionStore(file, 3);

    const admission = createVersionAdmission({
      store,
      now: clock.now,
      replay: { playChains: () => Promise.resolve(replies.shift() ?? { kind: 'match' }) },
      schedule: (_delay, retry) => {
        retries.push(retry);

        return () => {
          retries.length = 0;
        };
      },
    });

    const settlement = createSettlement({
      file,
      ledger,
      reports,
      clock,
      readRules: store.readRules,
      run: (_id, work) => Promise.resolve(file.run(work)),
      play: replay,
      readStageKey: () => Promise.resolve({ kind: 'key', key: new Uint8Array(32) }),
    });

    return { file, engine, ledger, reports, store, admission, settlement };
  };

  let game = open();

  onTestFinished(() => {
    game.file.close();
  });

  const random = crypto.getRandomValues.bind(crypto);
  const readRandom = (size: number) => random(new Uint8Array(size));

  const makeAvatar = (requestID: string = input.requestID) =>
    game.file.run((tx) =>
      createAvatar(
        tx,
        player,
        { ...input, requestID, name: requestID === 'held' ? 'Mira' : input.name },
        {
          ...clock,
          random: readRandom,
          addAvatar: game.ledger.transaction(tx).addAvatar,
        },
      ),
    );

  const made = makeAvatar();

  assert.ok(made.kind === 'created');

  const avatarID = made.avatar.avatarID;

  const rewards = () =>
    game.file.run((tx) =>
      readRewards(tx, player, { avatarID, cursor: null }, game.ledger.transaction(tx).readBatch),
    );

  const list = () => game.file.run((tx) => listAvatars(tx, player));

  return {
    game,
    news: { versions: [], marks: [], askAgainMs: null },
    replies,
    retries,
    image: {
      checkedAgainst: null,
      rulesFile,
      content: { kind: 'released' as const, document: content },
    },
    avatarID,
    makeAvatar,
    made,
    list,
    random: readRandom,
    rewards,
    item,
    player,
    clock,
    reopen() {
      game.file.close();

      game = open();

      return game;
    },
  };
}

test('it registers once, hides deleted avatars and retains the request key', () => {
  const ctx = setupTest();

  expect(ctx.makeAvatar()).toStrictEqual(ctx.made);
  expect(ctx.list()).toStrictEqual([ctx.made.avatar]);

  const file = ctx.game.file;

  file.run((tx) =>
    tx.all(
      play.updateTable('play_avatars').set({ deleted_at_ms: 44 }).where('id', '=', ctx.avatarID),
    ),
  );

  expect(ctx.list()).toStrictEqual([]);
  expect(() => file.run((tx) => readAvatar(tx, ctx.player, ctx.avatarID))).toThrow('NOT_FOUND');
  expect(ctx.makeAvatar().kind).not.toBe('created');
});

test('it rolls back mint and XP on report failure, then pays once across restart and lost replies', async () => {
  const ctx = setupTest();
  const file = ctx.game.file;
  const admission = ctx.game.admission;
  const store = ctx.game.store;
  const settlement = ctx.game.settlement;
  const engine = ctx.game.engine;
  const player = ctx.player;
  const clock = ctx.clock;
  const avatarID = ctx.avatarID;
  const deviceID = 'phone';
  const readNews = () => ctx.news;

  const historyID = file.run((tx) => {
    const ticket = createSignInNumber(tx, player, 0, 42);

    takeDevice(
      tx,
      player,
      { ...ticket, deviceID, histories: [] },
      { ...clock, random: ctx.random, observed: 0, dayLimitMs: null },
    );

    const opened = openAvatar(
      tx,
      player,
      { avatarID, deviceID, unsentIDs: [] },
      {
        ...clock,
        dayLimitMs: null,
        random: ctx.random,
        readNews,
        readVersion: () => {
          throw new Error('Unexpected open stage');
        },
      },
    );

    if (opened.kind !== 'opened') {
      throw new Error('Expected history');
    }

    return opened.historyID;
  });

  const request = { avatarID, nodeIDs: ['0_0', '3_0'] };

  const owner = {
    read: file.run,
    run: (_id: string, work: Parameters<Parameters<typeof revealNodes>[2]['run']>[1]) =>
      Promise.resolve(file.run(work)),
  };

  const nodes = await revealNodes(player, request, {
    ...owner,
    readNodeKey: () => Promise.resolve({ kind: 'key', key: new Uint8Array(32) }),
  });

  expect(nodes).toHaveLength(1);

  const [node] = nodes;

  assert.ok(node && node.id === '0_0');

  await expect(
    revealNodes(
      player,
      { avatarID, nodeIDs: ['0_0'] },
      {
        ...owner,
        readNodeKey: () => {
          throw new Error('Already revealed');
        },
      },
    ),
  ).resolves.toStrictEqual(nodes);

  const fields = {
    avatarID,
    historyID,
    version: 1,
    body: null,
    deviceAtMs: 1,
    playedMs: 0,
    facts: [],
    stated: { core: 42, puts: [], pay: null },
  };

  const abandoned = buildEntry({
    ...fields,
    role: 'opens',
    kind: 'open-stage',
    previousID: historyID,
  });

  const step = buildStep({
    openEntryID: abandoned.id,
    previousID: abandoned.id,
    result: abandoned.result,
    atMs: 1,
  });

  const opening = buildEntry({
    ...fields,
    role: 'opens',
    kind: 'open-stage',
    facts: [{ id: 'revealed-node:0_0', hash: hashFact({ ...node }) }],
    previousID: abandoned.id,
  });

  const close = buildEntry({
    ...fields,
    role: 'closes',
    kind: 'close-stage',
    previousID: opening.id,
  });

  const send = () =>
    file.run((tx) =>
      deliver(
        tx,
        player,
        {
          avatarID,
          deviceID,
          historyID,
          plan: null,
          rights: [],
          afterID: null,
          links: [
            { kind: 'entry', entry: abandoned },
            { kind: 'step', step },
            { kind: 'entry', entry: opening },
            { kind: 'entry', entry: close },
          ],
        },
        {
          ...clock,
          dayLimitMs: null,
          readNews,
          ledger: { readRight: () => null },
          admit: (entry, avatar) =>
            checkVersion(tx, avatar, entry, {
              store,
              nowMs: 42,
              retryAfterMs: admission.readRetryMs(),
            }),
        },
      ),
    );

  const schedules = [
    ['busy', [1000, 1000]],
    [
      'unknown',
      [1000, 2000, 4000, 8000, 16_000, 32_000, 64_000, 128_000, 256_000, 300_000, 300_000],
    ],
    ['stopped', [60_000, 120_000, 240_000, 480_000, 960_000, 1_920_000, 3_600_000, 3_600_000]],
  ] as const;

  for (const [kind, delays] of schedules) {
    ctx.replies.push(...delays.map(() => ({ kind })));
  }

  await admission.run(ctx.image);

  const expected = schedules.flatMap(([, delays]) =>
    delays.map((retryAfterMs) => ({
      lastStoredID: null,
      outcome: { kind: 'wait', reason: 'version-not-known-yet', retryAfterMs },
    })),
  );

  const replies: Array<unknown> = [];

  while (replies.length < expected.length) {
    const reply = send();

    replies.push({ lastStoredID: reply.lastStoredID, outcome: reply.outcome });

    const retry = ctx.retries.shift();

    assert.ok(retry);

    await retry();
  }

  expect(replies).toStrictEqual(expected);
  expect(send().outcome.kind).toBe('landed');
  expect(send().lastStoredID).toBe(close.id);

  await expect(settlement.runPass(avatarID)).resolves.toBe('settled');

  expect(engine.all('SELECT id FROM play_steps', [])).toStrictEqual([{ id: step.id }]);

  engine.all(
    "CREATE TRIGGER fail_replacement BEFORE DELETE ON play_steps BEGIN SELECT RAISE(ABORT,'keep steps'); END",
    [],
  );

  await expect(settlement.runPass(avatarID)).rejects.toThrow();

  expect(engine.all('SELECT settled_entry_id FROM play_avatars', [])).toStrictEqual([
    { settled_entry_id: abandoned.id },
  ]);

  engine.all('DROP TRIGGER fail_replacement', []);

  await expect(settlement.runPass(avatarID)).resolves.toBe('settled');

  expect(engine.all('SELECT id FROM play_steps', [])).toStrictEqual([]);

  expect(engine.all('SELECT unpaid_bytes FROM play_writers', [])).toStrictEqual([
    { unpaid_bytes: JSON.stringify(close).length },
  ]);

  expect(ctx.rewards()).toStrictEqual({ kind: 'page', rewards: [], nextCursor: null });

  engine.all('ALTER TABLE reports_play RENAME TO missing_reports', []);

  await expect(settlement.runPass(avatarID)).rejects.toThrow();

  expect(ctx.list()[0]?.xp).toBe(0);

  await expect(ctx.game.ledger.avatar(avatarID).listGear(null)).resolves.toStrictEqual([]);

  expect(ctx.rewards()).toStrictEqual({ kind: 'page', rewards: [], nextCursor: null });

  engine.all('ALTER TABLE missing_reports RENAME TO reports_play', []);

  const next = ctx.reopen();

  expect(next.store.readLive()?.number).toBe(1);
  expect(next.settlement.readPending()).toStrictEqual([avatarID]);

  await expect(
    Promise.all([next.settlement.runPass(avatarID), next.settlement.runPass(avatarID)]),
  ).resolves.toStrictEqual(['settled', 'moved']);

  const final = ctx.reopen();

  await expect(final.settlement.runPass(avatarID)).resolves.toBe('idle');

  expect(ctx.list()[0]?.xp).toBe(9);

  expect(ctx.rewards()).toStrictEqual({
    kind: 'page',
    rewards: [{ entryID: close.id, xp: 9, items: [ctx.item], counts: [] }],
    nextCursor: null,
  });

  const page = await final.reports.readReports(0, 10);

  expect(page.reports).toHaveLength(1);
});

test('it keeps the steps and the build of a stage through a choice, and reports what was worn', async () => {
  const ctx = setupTest();
  const game = ctx.game;
  const player = ctx.player;
  const avatarID = ctx.avatarID;
  const deviceID = 'phone';

  await game.admission.run(ctx.image);

  const ports = { ...ctx.clock, dayLimitMs: null, random: ctx.random, readNews: () => ctx.news };

  const historyID = game.file.run((tx) => {
    const ticket = createSignInNumber(tx, player, 0, 42);

    takeDevice(tx, player, { ...ticket, deviceID, histories: [] }, { ...ports, observed: 0 });

    const opened = openAvatar(
      tx,
      player,
      { avatarID, deviceID, unsentIDs: [] },
      {
        ...ports,
        readVersion: () => {
          throw new Error('Unexpected stage');
        },
      },
    );

    assert.ok(opened.kind === 'opened');

    return opened.historyID;
  });

  const fields = {
    avatarID,
    historyID,
    version: 1,
    body: null,
    deviceAtMs: 1,
    playedMs: 0,
    facts: [],
    stated: { core: 42, puts: [], pay: null },
  };

  const start = buildEntry({
    ...fields,
    role: 'opens',
    kind: 'open-stage',
    previousID: historyID,
  });

  const step = buildStep({
    openEntryID: start.id,
    previousID: start.id,
    result: start.result,
    atMs: 1,
  });

  const key = { kind: 'build', id: 'build' };
  const value = { shape: 7, worn: {}, skillID: 'heavy-swing' };

  const choice = buildEntry({
    ...fields,
    role: 'other',
    kind: 'choose-skill',
    previousID: start.id,
    stated: { ...fields.stated, puts: [{ key, value }] },
  });

  const close = buildEntry({
    ...fields,
    role: 'closes',
    kind: 'close-stage',
    previousID: choice.id,
  });

  const links: Array<ChainLink> = [
    { kind: 'entry', entry: start },
    { kind: 'step', step },
    { kind: 'entry', entry: choice },
    { kind: 'entry', entry: close },
  ];

  game.file.run((tx) =>
    deliver(
      tx,
      player,
      { avatarID, deviceID, historyID, links, afterID: null, plan: null, rights: [] },
      { ...ports, admit: () => null, ledger: { readRight: () => null } },
    ),
  );

  const readSaved = () => ({
    steps: game.engine.all('SELECT id FROM play_steps', []),
    records: game.engine.all('SELECT kind, id, value_json FROM play_records', []),
  });

  await game.settlement.runPass(avatarID);
  await game.settlement.runPass(avatarID);

  const chosen = readSaved();

  await game.settlement.runPass(avatarID);

  const records = [{ ...key, value_json: stringifyCanonical(value) }];

  const page = await game.reports.readReports(0, 10);

  expect({
    chosen,
    closed: readSaved(),
    worn: page.reports.map((report) => report.worn),
  }).toStrictEqual({
    chosen: { steps: [{ id: step.id }], records },
    closed: { steps: [], records },
    worn: [[{ itemID: 'sword', class: 'weapon' }]],
  });
});

test('it replaces a full stage at the account limit without spending another stage reservation', async () => {
  const ctx = setupTest();
  let game = ctx.game;
  const player = ctx.player;
  const clock = ctx.clock;
  const avatarID = ctx.avatarID;
  const deviceID = 'phone';

  await game.admission.run(ctx.image);

  const held = ctx.makeAvatar('held');

  assert.ok(held.kind === 'created');

  const readNews = () => ctx.news;
  const ledger = { readRight: () => null };
  const ports = { ...clock, dayLimitMs: null, readNews, admit: () => null, ledger };

  const historyID = game.file.run((tx) => {
    const ticket = createSignInNumber(tx, player, 0, 42);

    takeDevice(
      tx,
      player,
      { ...ticket, deviceID, histories: [] },
      { ...clock, random: ctx.random, observed: 0, dayLimitMs: null },
    );

    const opened = openAvatar(
      tx,
      player,
      { avatarID, deviceID, unsentIDs: [] },
      {
        ...clock,
        dayLimitMs: null,
        random: ctx.random,
        readNews,
        readVersion: () => {
          throw new Error('Unexpected stage');
        },
      },
    );

    assert.ok(opened.kind === 'opened');

    return opened.historyID;
  });

  const send = (afterID: string | null, links: ReadonlyArray<ChainLink>) =>
    game.file.run((tx) =>
      deliver(
        tx,
        player,
        { avatarID, deviceID, historyID, afterID, links, plan: null, rights: [] },
        ports,
      ),
    );

  const fields = {
    avatarID,
    historyID,
    version: 1,
    body: null,
    deviceAtMs: 1,
    playedMs: 0,
    facts: [],
    stated: { core: 42, puts: [], pay: null },
  };

  const start = (previousID: string) =>
    buildEntry({ ...fields, role: 'opens', kind: 'open-stage', previousID });

  const first = start(historyID);

  expect(send(null, [{ kind: 'entry', entry: first }]).lastStoredID).toBe(first.id);

  await expect(game.settlement.runPass(avatarID)).resolves.toBe('settled');

  const steps: Array<ChainLink> = [];
  let tip = first.id;

  for (let index = 0; index < 1000; index++) {
    const step = buildStep({
      openEntryID: first.id,
      previousID: tip,
      result: first.result,
      atMs: 7_200_000,
    });

    steps.push({ kind: 'step', step });

    tip = step.id;
  }

  const size = JSON.stringify(
    buildStep({
      openEntryID: first.id,
      previousID: first.id,
      result: first.result,
      atMs: 7_200_000,
    }),
  ).length;

  const pinned = 67_108_864 - 2 * 32_768 - 1000 * size;

  game.engine.all('UPDATE play_avatars SET held_at_ms=1 WHERE id=?', [held.avatar.avatarID]);
  game.engine.all('UPDATE play_writers SET unpaid_bytes=?', [pinned]);

  const mid = send(first.id, steps.slice(0, 500)).lastStoredID;

  expect(send(mid, steps.slice(500)).lastStoredID).toBe(tip);

  const second = start(first.id);
  const third = start(second.id);
  const replace: ChainLink = { kind: 'entry', entry: second };
  const again: ChainLink = { kind: 'entry', entry: third };

  const check = (bytes: number) => {
    expect(bytes).toBeLessThanOrEqual(67_108_864);

    expect(game.engine.all('SELECT unpaid_bytes FROM play_writers', [])).toStrictEqual([
      { unpaid_bytes: bytes },
    ]);
  };

  game = ctx.reopen();

  expect(send(tip, [replace, again])).toMatchObject({
    lastStoredID: second.id,
    outcome: { kind: 'wait', reason: 'too-much-unpaid' },
  });

  game = ctx.reopen();

  expect(send(tip, [replace]).outcome.kind).toBe('landed');

  const step = buildStep({
    openEntryID: second.id,
    previousID: second.id,
    result: second.result,
    atMs: 1,
  });

  expect(send(second.id, [{ kind: 'step', step }]).outcome.kind).toBe('wait');

  check(pinned + 1000 * size + JSON.stringify(second).length);

  await expect(game.settlement.runPass(avatarID)).resolves.toBe('settled');

  game = ctx.reopen();

  check(pinned);

  expect(send(second.id, [again]).lastStoredID).toBe(third.id);

  await expect(game.settlement.runPass(avatarID)).resolves.toBe('settled');

  check(pinned);

  const close = buildEntry({
    ...fields,
    role: 'closes',
    kind: 'close-stage',
    previousID: third.id,
  });

  expect(send(third.id, [{ kind: 'entry', entry: close }]).lastStoredID).toBe(close.id);

  await expect(game.settlement.runPass(avatarID)).resolves.toBe('settled');

  check(pinned);
});
