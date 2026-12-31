import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildEntry, buildStep } from '@vers/chain';
import { openFile } from '@vers/sqlite';
import type { Tx } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { createAvatar } from '../create-avatar';
import { deliver } from '../deliver';
import { createSignInNumber, openAvatar, readWriter } from '../open-avatar';
import { play } from '../storage/play';
import { gameShape } from '../tables';
import type { DeliverInput } from '../types';
import { leaveDevice } from './leave-device';
import { takeDevice } from './take-device';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-sign-out-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const player = { accountID: 'ada', sessionID: null };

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
  };

  const withGame = (work: (tx: Tx) => void) => {
    const opened = openFile(openBunEngine(join(folder, 'game.db')), gameShape);

    assert.ok(opened.kind === 'opened');

    try {
      opened.file.run<undefined>((tx) => {
        work(tx);
      });
    } finally {
      opened.file.close();
    }
  };

  const readObserved = (tx: Tx) => readWriter(tx, player)?.sign_in_number ?? 0;

  const signIn = (tx: Tx, deviceID: string) => {
    const observed = readObserved(tx);
    const signInNumber = createSignInNumber(tx, player, observed, 42).signInNumber;
    const input = { deviceID, signInNumber, histories: [] };

    return { input, answer: takeDevice(tx, player, input, { ...ports, observed }) };
  };

  type Keep = Parameters<typeof leaveDevice>[2]['keep'];

  const leave = (tx: Tx, deviceID: string, signInNumber: number, keep: Keep) =>
    leaveDevice(
      tx,
      player,
      { deviceID, signInNumber, keep },
      { observed: readObserved(tx), now: ports.now },
    );

  const create = (tx: Tx, name: string) => {
    const made = createAvatar(
      tx,
      player,
      { requestID: name, name, way: 'self-found' },
      { ...ports, addAvatar: () => {} },
    );

    assert.ok(made.kind === 'created');

    return made.avatar.avatarID;
  };

  const open = (tx: Tx, deviceID: string, avatarID: string) => {
    const opened = openAvatar(tx, player, { avatarID, deviceID, unsentIDs: [] }, ports);

    assert.ok(opened.kind === 'opened');

    return opened;
  };

  const send = (
    tx: Tx,
    deviceID: string,
    avatar: Pick<DeliverInput, 'afterID' | 'avatarID' | 'historyID'>,
    links: DeliverInput['links'],
  ) => deliver(tx, player, { ...avatar, deviceID, links, plan: null, rights: [] }, ports);

  // lands an opening, two steps and a close
  const playFight = (tx: Tx, deviceID: string, avatarID: string) => {
    const opened = open(tx, deviceID, avatarID);
    const historyID = opened.historyID;

    const fields = {
      avatarID,
      historyID,
      body: null,
      version: 1,
      playedMs: 0,
      deviceAtMs: 1,
      facts: [],
      stated: { core: 42, puts: [], pay: null },
    };

    const start = buildEntry({
      ...fields,
      role: 'opens',
      kind: 'open-stage',
      previousID: opened.tipEntryID ?? historyID,
    });

    const step = { openEntryID: start.id, result: 'a'.repeat(64) };
    const first = buildStep({ ...step, previousID: start.id, atMs: 1 });
    const second = buildStep({ ...step, previousID: first.id, atMs: 2 });
    const role = { role: 'closes', kind: 'close-stage' } as const;
    const close = buildEntry({ ...fields, ...role, previousID: start.id });
    const avatar = { avatarID, historyID, afterID: opened.lastStoredID };

    const reply = send(tx, deviceID, avatar, [
      { kind: 'entry', entry: start },
      { kind: 'step', step: first },
      { kind: 'step', step: second },
      { kind: 'entry', entry: close },
    ]);

    assert.equal(reply.outcome.kind, 'landed');

    return { avatarID, historyID, startID: start.id, first, second, closeID: close.id };
  };

  const rows = {
    writers: play.selectFrom('play_writers').selectAll(),
    avatars: play.selectFrom('play_avatars').selectAll().orderBy('id'),
    histories: play.selectFrom('play_histories').selectAll().orderBy('id'),
    entries: play.selectFrom('play_entries').selectAll().orderBy('id'),
    steps: play.selectFrom('play_steps').selectAll().orderBy('id'),
  };

  const readState = (tx: Tx) => ({
    writers: tx.all(rows.writers),
    avatars: tx.all(rows.avatars),
    histories: tx.all(rows.histories),
    entries: tx.all(rows.entries),
    steps: tx.all(rows.steps),
  });

  return { player, ports, withGame, signIn, leave, create, open, send, playFight, readState };
}

test('it ends every history at the link that the device named, and takes no more play from them', () => {
  const ctx = setupTest();

  ctx.withGame((tx) => {
    const named = ctx.create(tx, 'Ada');
    const other = ctx.create(tx, 'Bea');
    const unplayed = ctx.create(tx, 'Cleo');
    const number = ctx.signIn(tx, 'laptop').input.signInNumber;
    const cut = ctx.playFight(tx, 'laptop', named);
    const whole = ctx.playFight(tx, 'laptop', other);

    const answer = ctx.leave(tx, 'laptop', number, [
      { avatarID: named, historyID: cut.historyID, lastStoredID: cut.first.id },
    ]);

    const histories = ctx.readState(tx).histories;

    const late = ctx.send(
      tx,
      'laptop',
      { avatarID: named, historyID: cut.historyID, afterID: cut.first.id },
      [{ kind: 'step', step: cut.second }],
    );

    ctx.signIn(tx, 'phone');

    const opened = [named, other, unplayed].map((id) => ctx.open(tx, 'phone', id));

    expect(answer).toStrictEqual({
      kind: 'left',
      kept: [{ avatarID: named, lastEntryID: cut.startID }],
    });

    expect(histories.map((row) => [row.end_reason, row.ended_at_ms])).toStrictEqual([
      ['signed-out', 42],
      ['signed-out', 42],
    ]);

    expect(late.outcome).toStrictEqual({
      kind: 'history-ended',
      historyID: cut.historyID,
      reason: 'signed-out',
    });

    expect(late.lastStoredID).toBe(cut.startID);

    expect(opened.map((avatar) => [avatar.lastStoredID, avatar.openStage?.steps])).toStrictEqual([
      [cut.first.id, [cut.first]],
      [whole.closeID, undefined],
      [null, undefined],
    ]);
  });
});

test('it takes the steps of a fight that is played again after a sign-out made them void', () => {
  const ctx = setupTest();

  ctx.withGame((tx) => {
    const avatarID = ctx.create(tx, 'Ada');
    const number = ctx.signIn(tx, 'laptop').input.signInNumber;
    const played = ctx.playFight(tx, 'laptop', avatarID);
    const historyID = played.historyID;

    ctx.leave(tx, 'laptop', number, [{ avatarID, historyID, lastStoredID: played.startID }]);
    ctx.signIn(tx, 'laptop');

    const opened = ctx.open(tx, 'laptop', avatarID);

    const close = buildEntry({
      avatarID,
      historyID: opened.historyID,
      previousID: played.startID,
      role: 'closes',
      kind: 'close-stage',
      body: null,
      version: 1,
      playedMs: 0,
      deviceAtMs: 1,
      facts: [],
      stated: { core: 42, puts: [], pay: null },
    });

    const avatar = { avatarID, historyID: opened.historyID, afterID: played.startID };

    const reply = ctx.send(tx, 'laptop', avatar, [
      { kind: 'step', step: played.first },
      { kind: 'step', step: played.second },
      { kind: 'entry', entry: close },
    ]);

    expect(reply.outcome).toStrictEqual({ kind: 'landed' });
    expect(reply.lastStoredID).toBe(close.id);
  });
});

test('it voids all the play of a history when the device knew of none, and stops counting its bytes', () => {
  const ctx = setupTest();

  ctx.withGame((tx) => {
    const avatarID = ctx.create(tx, 'Ada');
    const number = ctx.signIn(tx, 'laptop').input.signInNumber;
    const played = ctx.playFight(tx, 'laptop', avatarID);
    const before = ctx.readState(tx);

    const answer = ctx.leave(tx, 'laptop', number, [
      { avatarID, historyID: played.historyID, lastStoredID: null },
    ]);

    const after = ctx.readState(tx);

    expect(answer).toStrictEqual({ kind: 'left', kept: [{ avatarID, lastEntryID: null }] });
    expect(before.writers[0]?.unpaid_bytes).toBeGreaterThan(0);
    expect(after.writers[0]).toMatchObject({ unpaid_bytes: 0, device_id: null });

    expect(after.avatars[0]).toMatchObject({
      history_id: null,
      tip_id: null,
      tip_entry_id: null,
      open_entry_id: null,
      link_count: 0,
    });

    expect(after.steps).toStrictEqual([]);

    expect(
      after.entries.map((row) => [row.void_at_ms, row.entry_json, row.stated_json, row.bytes]),
    ).toStrictEqual([
      [42, null, null, 0],
      [42, null, null, 0],
    ]);
  });
});

test('it gives the same answer to a repeat, and changes nothing for it or for a late sign-in', () => {
  const ctx = setupTest();

  ctx.withGame((tx) => {
    const avatarID = ctx.create(tx, 'Ada');
    const signedIn = ctx.signIn(tx, 'laptop');
    const number = signedIn.input.signInNumber;
    const played = ctx.playFight(tx, 'laptop', avatarID);
    const keep = [{ avatarID, historyID: played.historyID, lastStoredID: played.first.id }];
    const first = ctx.leave(tx, 'laptop', number, keep);
    const state = ctx.readState(tx);
    const again = ctx.leave(tx, 'laptop', number, keep);
    const late = takeDevice(tx, ctx.player, signedIn.input, { ...ctx.ports, observed: number });

    expect(first.kind).toBe('left');
    expect(again).toStrictEqual(first);
    expect(late).toStrictEqual({ kind: 'later-sign-in-won' });
    expect(ctx.readState(tx)).toStrictEqual(state);
  });
});

test('it refuses a sign-out that a newer sign-in overtook, and tells another device what stayed', () => {
  const ctx = setupTest();

  ctx.withGame((tx) => {
    const avatarID = ctx.create(tx, 'Ada');
    const number = ctx.signIn(tx, 'laptop').input.signInNumber;
    const played = ctx.playFight(tx, 'laptop', avatarID);
    const keep = [{ avatarID, historyID: played.historyID, lastStoredID: null }];

    ctx.signIn(tx, 'laptop');

    const sameDevice = ctx.leave(tx, 'laptop', number, keep);

    ctx.signIn(tx, 'phone');

    const state = ctx.readState(tx);
    const otherDevice = ctx.leave(tx, 'laptop', number, keep);

    expect(sameDevice).toStrictEqual({ kind: 'later-sign-in-won' });

    expect(otherDevice).toStrictEqual({
      kind: 'not-your-device',
      kept: [{ avatarID, lastEntryID: played.closeID }],
    });

    expect(ctx.readState(tx)).toStrictEqual(state);
  });
});

test('it changes nothing when it lacks a link, a history, an avatar or the sign-in that the device names', () => {
  const ctx = setupTest();

  ctx.withGame((tx) => {
    const avatarID = ctx.create(tx, 'Ada');
    const number = ctx.signIn(tx, 'laptop').input.signInNumber;
    const played = ctx.playFight(tx, 'laptop', avatarID);
    const historyID = played.historyID;
    const state = ctx.readState(tx);
    const stored = [{ avatarID, historyID, lastStoredID: null }];

    const link = ctx.leave(tx, 'laptop', number, [
      { avatarID, historyID, lastStoredID: 'missing' },
    ]);

    const history = ctx.leave(tx, 'laptop', number, [
      { avatarID, historyID: 'missing', lastStoredID: null },
    ]);

    const avatar = ctx.leave(tx, 'laptop', number, [
      ...stored,
      { avatarID: 'missing', historyID: 'missing', lastStoredID: null },
    ]);

    const signIn = ctx.leave(tx, 'laptop', number + 1, stored);

    expect([link, history, avatar, signIn]).toStrictEqual([
      { kind: 'links-missing' },
      { kind: 'links-missing' },
      { kind: 'links-missing' },
      { kind: 'links-missing' },
    ]);

    expect(ctx.readState(tx)).toStrictEqual(state);
  });
});

test('it refuses a session that another sign-in replaced while the call waited', () => {
  const ctx = setupTest();

  ctx.withGame((tx) => {
    ctx.create(tx, 'Ada');

    const number = ctx.signIn(tx, 'laptop').input.signInNumber;

    ctx.signIn(tx, 'phone');

    const state = ctx.readState(tx);

    const leaveLate = () =>
      leaveDevice(
        tx,
        ctx.player,
        { deviceID: 'laptop', signInNumber: number, keep: [] },
        { observed: number, now: ctx.ports.now },
      );

    expect(leaveLate).toThrow('UNAUTHORIZED');
    expect(ctx.readState(tx)).toStrictEqual(state);
  });
});
