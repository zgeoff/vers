import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildEntry } from '@vers/chain';
import { createLedger } from '@vers/ledger';
import { openFile } from '@vers/sqlite';
import type { Tx } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { createAvatar, listAvatars, readDeliveryAvatar } from './create-avatar';
import { deleteAvatar } from './delete-avatar';
import { deliver } from './deliver';
import { createSignInNumber, openAvatar, readWriter } from './open-avatar';
import { takeDevice } from './sign-in/take-device';
import { play } from './storage/play';
import { gameShape } from './tables';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-delete-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const opened = openFile(openBunEngine(join(folder, 'game.db')), gameShape);

  invariant(opened.kind === 'opened');
  onTestFinished(opened.file.close);

  const player = { accountID: 'ada', sessionID: null };
  const ended: Array<string> = [];

  const ports = {
    dayLimitMs: null,
    now: () => 42,
    random: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
    readNews: () => ({ versions: [], marks: [], askAgainMs: null }),
    readVersion: (number: number) => ({
      number,
      fileHash: 'file',
      contentVersion: 'map',
      lowestAppNumber: 1,
      goodForMs: 1,
    }),
    admit: () => null,
    ledger: { readRight: () => null },
    endAvatar: (avatarID: string) => {
      ended.push(avatarID);
    },
  };

  const create = (tx: Tx, name: string) => {
    const input = { requestID: crypto.randomUUID(), name, way: 'trade' } as const;
    const made = createAvatar(tx, player, input, { ...ports, addAvatar: () => {} });

    invariant(made.kind === 'created');

    return made.avatar.avatarID;
  };

  const signIn = (tx: Tx, deviceID: string) => {
    const observed = readWriter(tx, player)?.sign_in_number ?? 0;
    const signInNumber = createSignInNumber(tx, player, observed, 42).signInNumber;

    takeDevice(tx, player, { deviceID, signInNumber, histories: [] }, { ...ports, observed });

    return signInNumber;
  };

  // lands the opening of a fight, which stays unpaid
  const startFight = (tx: Tx, deviceID: string, avatarID: string) => {
    const found = openAvatar(tx, player, { avatarID, deviceID, unsentIDs: [] }, ports);

    invariant(found.kind === 'opened');

    const historyID = found.historyID;

    const entry = buildEntry({
      avatarID,
      historyID,
      body: null,
      version: 1,
      playedMs: 0,
      deviceAtMs: 1,
      facts: [],
      stated: { core: 42, puts: [], pay: null },
      role: 'opens',
      kind: 'open-stage',
      previousID: found.tipEntryID ?? historyID,
    });

    const afterID = found.lastStoredID;
    const input = { avatarID, deviceID, historyID, afterID, plan: null, rights: [] };
    const reply = deliver(tx, player, { ...input, links: [{ kind: 'entry', entry }] }, ports);

    invariant(reply.outcome.kind === 'landed');

    return input;
  };

  const readUnpaid = (tx: Tx) => ({
    voidAtMs: tx
      .all(play.selectFrom('play_entries').select('void_at_ms').orderBy('position'))
      .map((row) => row.void_at_ms),
    bytes: readWriter(tx, player)?.unpaid_bytes,
  });

  return { file: opened.file, player, ports, ended, create, signIn, startFight, readUnpaid };
}

test('it ends the history and the goods of the avatar, and makes its unpaid play void', () => {
  const ctx = setupTest();

  const found = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'Ada');
    const observed = ctx.signIn(tx, 'laptop');
    const delivery = ctx.startFight(tx, 'laptop', avatarID);

    const answer = deleteAvatar(
      tx,
      ctx.player,
      { avatarID, name: 'Ada' },
      { ...ctx.ports, observed },
    );

    const late = deliver(tx, ctx.player, { ...delivery, links: [] }, ctx.ports);

    return {
      avatarID,
      historyID: delivery.historyID,
      answer,
      late: late.outcome,
      unpaid: ctx.readUnpaid(tx),
      listed: listAvatars(tx, ctx.player),
      deletedAtMs: readDeliveryAvatar(tx, ctx.player, avatarID).deleted_at_ms,
    };
  });

  expect(found).toStrictEqual({
    avatarID: expect.any(String),
    historyID: expect.any(String),
    answer: { kind: 'deleted' },
    late: { kind: 'history-ended', historyID: found.historyID, reason: 'avatar-deleted' },
    unpaid: { voidAtMs: [42], bytes: 0 },
    listed: [],
    deletedAtMs: 42,
  });

  expect(ctx.ended).toStrictEqual([found.avatarID]);
});

test('it closes the account of the avatar in the ledger, which then takes no goods for it', () => {
  const ctx = setupTest();

  const ledger = createLedger(
    ctx.file,
    {
      createGrantID: () => 'grant',
      readInUse: () => [],
      readCounted: () => null,
      readCraftKey: () => Promise.resolve({ kind: 'unknown' }),
      findAccountID: () => null,
      isSigned: () => Promise.resolve(false),
      makeCrafted: () => ({ kind: 'does-not-fit' }),
    },
    { limits: {}, retired: [], clock: { now: () => 42 }, statNames: [] },
  );

  const item = {
    base: 'blade',
    class: 'weapon',
    rarity: 'common',
    slots: 2,
    baseLines: [],
    affixes: [],
    madeFrom: [],
  } as const;

  const answers = ctx.file.run((tx) => {
    const owner = ledger.transaction(tx);
    const avatarID = ctx.create(tx, 'Ada');

    owner.addAvatar(avatarID, 'trade');

    const mint = { kind: 'mint', to: avatarID, counts: [] } as const;

    const before = owner.submit({
      key: 'first',
      moves: [{ ...mint, items: [{ ...item, id: 'one' }] }],
    });

    const ports = { ...ctx.ports, observed: 0, endAvatar: owner.endAvatar };

    deleteAvatar(tx, ctx.player, { avatarID, name: 'Ada' }, ports);

    const after = owner.submit({
      key: 'second',
      moves: [{ ...mint, items: [{ ...item, id: 'two' }] }],
    });

    return { before: before.kind, after };
  });

  expect(answers).toStrictEqual({
    before: 'done',
    after: { kind: 'refused', why: 'no-such-party' },
  });
});

test('it makes void what an earlier device landed and the game never paid', () => {
  const ctx = setupTest();

  const unpaid = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'Ada');

    ctx.signIn(tx, 'laptop');
    ctx.startFight(tx, 'laptop', avatarID);

    const observed = ctx.signIn(tx, 'phone');

    deleteAvatar(tx, ctx.player, { avatarID, name: 'Ada' }, { ...ctx.ports, observed });

    return ctx.readUnpaid(tx);
  });

  expect(unpaid).toStrictEqual({ voidAtMs: [42], bytes: 0 });
});

test('it keeps an avatar whose name the player typed wrong', () => {
  const ctx = setupTest();

  const found = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'Ada');
    const input = { avatarID, name: 'Adam' };
    const answer = deleteAvatar(tx, ctx.player, input, { ...ctx.ports, observed: 0 });

    return { answer, listed: listAvatars(tx, ctx.player).map((avatar) => avatar.name) };
  });

  expect(found).toStrictEqual({ answer: { kind: 'name-differs' }, listed: ['Ada'] });
  expect(ctx.ended).toStrictEqual([]);
});

test('it answers a repeat the same, and leaves a new avatar of the same name alone', () => {
  const ctx = setupTest();

  const found = ctx.file.run((tx) => {
    const ports = { ...ctx.ports, observed: 0 };
    const input = { avatarID: ctx.create(tx, 'Ada'), name: 'Ada' };

    deleteAvatar(tx, ctx.player, input, ports);

    const nextID = ctx.create(tx, 'Ada');
    const repeat = deleteAvatar(tx, ctx.player, input, ports);

    return {
      input,
      nextID,
      repeat,
      listed: listAvatars(tx, ctx.player).map((avatar) => avatar.avatarID),
    };
  });

  expect(found.repeat).toStrictEqual({ kind: 'deleted' });
  expect(found.listed).toStrictEqual([found.nextID]);
  expect(ctx.ended).toStrictEqual([found.input.avatarID]);
});

test("it refuses another account's avatar", () => {
  const ctx = setupTest();

  const remove = () =>
    ctx.file.run((tx) => {
      const input = { avatarID: ctx.create(tx, 'Ada'), name: 'Ada' };
      const other = { accountID: 'bea', sessionID: null };

      return deleteAvatar(tx, other, input, { ...ctx.ports, observed: 0 });
    });

  expect(remove).toThrow('NOT_FOUND');
});

test('it refuses a session that another sign-in replaced after the check', () => {
  const ctx = setupTest();

  const remove = () =>
    ctx.file.run((tx) => {
      const input = { avatarID: ctx.create(tx, 'Ada'), name: 'Ada' };
      const observed = ctx.signIn(tx, 'laptop');

      ctx.signIn(tx, 'phone');

      return deleteAvatar(tx, ctx.player, input, { ...ctx.ports, observed });
    });

  expect(remove).toThrow('UNAUTHORIZED');
});
