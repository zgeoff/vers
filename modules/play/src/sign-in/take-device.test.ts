import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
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
import { takeDevice } from './take-device';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-takeover-'));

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

  const withGame = <Answer>(name: string, work: (tx: Tx) => Answer) => {
    const opened = openFile(openBunEngine(join(folder, name)), gameShape);

    assert.ok(opened.kind === 'opened');

    try {
      const box: Array<Answer> = [];

      opened.file.run<undefined>((tx) => {
        box.push(work(tx));
      });

      const [answer] = box;

      assert.ok(box.length === 1 && answer !== undefined);

      return answer;
    } finally {
      opened.file.close();
    }
  };

  type Histories = Parameters<typeof takeDevice>[2]['histories'];

  const signIn = (tx: Tx, deviceID: string, saved: Histories = []) => {
    const observed = readWriter(tx, player)?.sign_in_number ?? 0;
    const ticket = createSignInNumber(tx, player, observed, 42);

    return { ticket, answer: take(tx, deviceID, ticket.signInNumber, saved) };
  };

  const take = (tx: Tx, deviceID: string, signInNumber: number, saved: Histories = []) =>
    takeDevice(
      tx,
      player,
      { deviceID, signInNumber, histories: saved },
      { ...ports, observed: readWriter(tx, player)?.sign_in_number ?? 0 },
    );

  const send = (tx: Tx, input: Omit<DeliverInput, 'plan' | 'rights'>) =>
    deliver(tx, player, { ...input, plan: null, rights: [] }, ports);

  const open = (tx: Tx, deviceID: string, avatarID: string) => {
    const opened = openAvatar(tx, player, { avatarID, deviceID, unsentIDs: [] }, ports);

    assert.ok(opened.kind === 'opened');

    return opened;
  };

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

  const playFight = (tx: Tx, deviceID: string, avatarID: string, ends: boolean) => {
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

    const close = buildEntry({
      ...fields,
      role: 'closes',
      kind: 'close-stage',
      previousID: start.id,
    });

    const played = ends ? [start, close] : [start];

    const reply = deliver(
      tx,
      player,
      {
        avatarID,
        deviceID,
        historyID,
        afterID: opened.lastStoredID,
        links: played.map((entry) => ({ kind: 'entry', entry })),
        plan: null,
        rights: [],
      },
      ports,
    );

    assert.equal(reply.outcome.kind, 'landed');

    return { id: avatarID, historyID, lastID: ends ? close.id : start.id };
  };

  const copyDetached = (from: string, to: string) => {
    copyFileSync(join(folder, from), join(folder, to));
    withGame(to, (tx) => tx.all(play.updateTable('play_writers').set({ device_id: null })));
  };

  const histories = play
    .selectFrom('play_histories')
    .select(['id', 'avatar_id', 'end_reason', 'ended_at_ms'])
    .orderBy('avatar_id')
    .orderBy('id');

  const listHistories = (tx: Tx) => tx.all(histories);
  const entries = play.selectFrom('play_entries').selectAll().orderBy('id');
  const listEntries = (tx: Tx) => tx.all(entries);

  return {
    player,
    ports,
    withGame,
    signIn,
    take,
    send,
    open,
    create,
    playFight,
    copyDetached,
    listHistories,
    listEntries,
  };
}

test('it continues each played avatar after its last entry when a device takes a detached copy', () => {
  const ctx = setupTest();

  const source = ctx.withGame('source.db', (tx) => {
    const played = [ctx.create(tx, 'Ada'), ctx.create(tx, 'Bea')];
    const unplayed = ctx.create(tx, 'Cleo');

    ctx.signIn(tx, 'laptop');

    return {
      unplayed,
      played: played.map((id) => ctx.playFight(tx, 'laptop', id, true)),
      entries: ctx.listEntries(tx),
    };
  });

  ctx.copyDetached('source.db', 'copy.db');

  const result = ctx.withGame('copy.db', (tx) => ({
    answer: ctx.signIn(tx, 'phone').answer,
    ended: ctx.listHistories(tx).filter((row) => row.end_reason !== null),
    played: source.played.map((avatar) => ctx.open(tx, 'phone', avatar.id)),
    unplayed: ctx.open(tx, 'phone', source.unplayed),
    entries: ctx.listEntries(tx),
  }));

  expect(result.entries).toHaveLength(4);
  expect(result.entries).toStrictEqual(source.entries);
  expect(result.answer).toStrictEqual({ kind: 'taken', timeLeftMs: null, restoredToMs: null });

  expect(result.ended).toStrictEqual(
    source.played
      .toSorted((left, right) => (left.id < right.id ? -1 : 1))
      .map((avatar) => ({
        id: avatar.historyID,
        avatar_id: avatar.id,
        end_reason: 'taken-over',
        ended_at_ms: 42,
      })),
  );

  expect(
    result.played.map((avatar) => [avatar.historyAfterID, avatar.lastStoredID, avatar.tipEntryID]),
  ).toStrictEqual(source.played.map((avatar) => [avatar.lastID, avatar.lastID, avatar.lastID]));

  expect(result.unplayed.historyAfterID).toBeNull();
});

test('it lands new play after the entries that a detached copy kept', () => {
  const ctx = setupTest();

  const source = ctx.withGame('source.db', (tx) => {
    const id = ctx.create(tx, 'Ada');

    ctx.signIn(tx, 'laptop');

    return ctx.playFight(tx, 'laptop', id, true);
  });

  ctx.copyDetached('source.db', 'copy.db');

  const result = ctx.withGame('copy.db', (tx) => {
    ctx.signIn(tx, 'phone');

    const next = ctx.playFight(tx, 'phone', source.id, true);

    return { next, opened: ctx.open(tx, 'phone', source.id) };
  });

  expect(result.next.historyID).not.toBe(source.historyID);

  expect([result.opened.historyAfterID, result.opened.lastStoredID]).toStrictEqual([
    source.lastID,
    result.next.lastID,
  ]);
});

test('it changes histories once when the same sign-in repeats after a restart', () => {
  const ctx = setupTest();

  ctx.withGame('source.db', (tx) => {
    const id = ctx.create(tx, 'Ada');

    ctx.signIn(tx, 'laptop');

    return ctx.playFight(tx, 'laptop', id, true);
  });

  ctx.copyDetached('source.db', 'copy.db');

  const first = ctx.withGame('copy.db', (tx) => ({
    signedIn: ctx.signIn(tx, 'phone'),
    histories: ctx.listHistories(tx),
  }));

  const repeated = ctx.withGame('copy.db', (tx) => ({
    answer: ctx.take(tx, 'phone', first.signedIn.ticket.signInNumber),
    histories: ctx.listHistories(tx),
  }));

  expect(first.histories).toHaveLength(2);

  expect(repeated).toStrictEqual({
    answer: first.signedIn.answer,
    histories: first.histories,
  });
});

test('it hands an open fight with its steps to a second device, and ends the first one', () => {
  const ctx = setupTest();

  const result = ctx.withGame('game.db', (tx) => {
    const avatarID = ctx.create(tx, 'Ada');

    ctx.signIn(tx, 'laptop');

    const started = ctx.playFight(tx, 'laptop', avatarID, false);
    const openEntryID = started.lastID;

    const first = buildStep({
      openEntryID,
      previousID: openEntryID,
      atMs: 1,
      result: 'a'.repeat(64),
    });

    const second = buildStep({
      openEntryID,
      previousID: first.id,
      atMs: 2,
      result: 'b'.repeat(64),
    });

    const laptop = { avatarID, deviceID: 'laptop', historyID: started.historyID };

    ctx.send(tx, { ...laptop, afterID: openEntryID, links: [{ kind: 'step', step: first }] });

    const answer = ctx.signIn(tx, 'phone').answer;
    const opened = ctx.open(tx, 'phone', avatarID);

    const late = ctx.send(tx, {
      ...laptop,
      afterID: first.id,
      links: [{ kind: 'step', step: second }],
    });

    const close = buildEntry({
      avatarID,
      historyID: opened.historyID,
      previousID: openEntryID,
      role: 'closes',
      kind: 'close-stage',
      body: null,
      version: 1,
      playedMs: 0,
      deviceAtMs: 1,
      facts: [],
      stated: { core: 42, puts: [], pay: null },
    });

    const landed = ctx.send(tx, {
      avatarID,
      deviceID: 'phone',
      historyID: opened.historyID,
      afterID: first.id,
      links: [
        { kind: 'step', step: second },
        { kind: 'entry', entry: close },
      ],
    });

    return {
      started,
      openEntryID,
      first,
      answer,
      opened,
      late,
      landed,
      closeID: close.id,
      laptopView: openAvatar(
        tx,
        { accountID: 'ada', sessionID: null },
        { avatarID, deviceID: 'laptop', unsentIDs: [openEntryID, 'unsent'] },
        ctx.ports,
      ),
    };
  });

  expect(result.answer).toStrictEqual({ kind: 'taken', timeLeftMs: null, restoredToMs: null });
  expect(result.opened.historyID).not.toBe(result.started.historyID);

  const news = {
    versions: [],
    marks: [],
    askAgainMs: 1000,
    timeLeftMs: null,
    settledID: null,
    isHeld: false,
  };

  expect(result.opened).toStrictEqual({
    kind: 'opened',
    name: 'Ada',
    way: 'self-found',
    mapSeed: expect.any(Number),
    historyID: expect.stringMatching(/^[0-9a-f]{32}$/u),
    historyAfterID: result.first.id,
    lastStoredID: result.first.id,
    tipEntryID: result.openEntryID,
    core: 42,
    openStage: {
      entryID: result.openEntryID,
      steps: [result.first],
      version: ctx.ports.readVersion(1),
    },
    storedIDs: [],
    gear: [],
    plan: null,
    sinceLastLinkMs: 0,
    news,
  });

  expect(result.late).toStrictEqual({
    outcome: {
      kind: 'history-ended',
      historyID: result.started.historyID,
      reason: 'taken-over',
    },
    lastStoredID: result.openEntryID,
    planNumber: 0,
    news,
  });

  expect(result.landed).toStrictEqual({
    outcome: { kind: 'landed' },
    lastStoredID: result.closeID,
    planNumber: 0,
    news,
  });

  expect(result.laptopView).toStrictEqual({
    kind: 'not-your-device',
    storedIDs: [result.openEntryID],
  });
});

test('it names the last entry of an ended history, or where the history began when it has none', () => {
  const ctx = setupTest();

  const result = ctx.withGame('game.db', (tx) => {
    const avatarID = ctx.create(tx, 'Ada');

    ctx.signIn(tx, 'laptop');

    const opened = ctx.open(tx, 'laptop', avatarID);

    const start = buildEntry({
      avatarID,
      historyID: opened.historyID,
      previousID: opened.historyID,
      role: 'opens',
      kind: 'open-stage',
      body: null,
      version: 1,
      playedMs: 0,
      deviceAtMs: 1,
      facts: [],
      stated: { core: 42, puts: [], pay: null },
    });

    const unsent = buildEntry({ ...start, previousID: start.id });

    const request = {
      avatarID,
      deviceID: 'laptop',
      historyID: opened.historyID,
      afterID: null,
      links: [{ kind: 'entry' as const, entry: start }],
    };

    ctx.send(tx, request);
    ctx.signIn(tx, 'phone');

    const idleID = ctx.open(tx, 'phone', avatarID).historyID;

    ctx.signIn(tx, 'laptop');

    const both = ctx.send(tx, {
      ...request,
      links: [...request.links, { kind: 'entry', entry: unsent }],
    });

    const idle = ctx.send(tx, {
      ...request,
      deviceID: 'phone',
      historyID: idleID,
      afterID: start.id,
      links: [],
    });

    const unknown = ctx.send(tx, { ...request, historyID: 'never' });

    return {
      startID: start.id,
      both: [both.outcome.kind, both.lastStoredID],
      idle: [idle.outcome.kind, idle.lastStoredID],
      unknown: unknown.outcome,
    };
  });

  expect(result.both).toStrictEqual(['history-ended', result.startID]);
  expect(result.idle).toStrictEqual(['history-ended', result.startID]);
  expect(result.unknown).toStrictEqual({ kind: 'history-unknown' });
});

test('it keeps the live history that a device names as it signs in again', () => {
  const ctx = setupTest();

  const result = ctx.withGame('game.db', (tx) => {
    const avatarID = ctx.create(tx, 'Ada');

    ctx.signIn(tx, 'laptop');

    const historyID = ctx.playFight(tx, 'laptop', avatarID, true).historyID;

    return {
      avatarID,
      historyID,
      answer: ctx.signIn(tx, 'laptop', [{ avatarID, historyID, afterID: null }]).answer,
      histories: ctx.listHistories(tx),
    };
  });

  expect(result.answer.kind).toBe('taken');

  expect(result.histories).toStrictEqual([
    {
      id: result.historyID,
      avatar_id: result.avatarID,
      end_reason: null,
      ended_at_ms: null,
    },
  ]);
});

test('it goes on with a history that a restored game never stored, from where it began', () => {
  const ctx = setupTest();

  const result = ctx.withGame('game.db', (tx) => {
    const ada = ctx.create(tx, 'Ada');
    const bea = ctx.create(tx, 'Bea');
    const cleo = ctx.create(tx, 'Cleo');

    ctx.signIn(tx, 'laptop');

    const lastID = ctx.playFight(tx, 'laptop', ada, true).lastID;

    ctx.playFight(tx, 'laptop', bea, true);

    ctx.signIn(tx, 'phone', [
      { avatarID: ada, historyID: 'ada-lost', afterID: lastID },
      { avatarID: bea, historyID: 'bea-lost', afterID: 'also-lost' },
      { avatarID: cleo, historyID: 'cleo-lost', afterID: null },
    ]);

    return {
      ada: ctx.open(tx, 'phone', ada).historyID,
      bea: ctx.open(tx, 'phone', bea).historyID,
      cleo: ctx.open(tx, 'phone', cleo).historyID,
    };
  });

  expect(result).toStrictEqual({
    ada: 'ada-lost',
    bea: expect.stringMatching(/^[0-9a-f]{32}$/u),
    cleo: 'cleo-lost',
  });
});

test('it refuses a late copy of a sign-in after another device signed in', () => {
  const ctx = setupTest();

  const result = ctx.withGame('game.db', (tx) => {
    const avatarID = ctx.create(tx, 'Ada');
    const first = ctx.signIn(tx, 'laptop').ticket.signInNumber;

    ctx.playFight(tx, 'laptop', avatarID, true);
    ctx.signIn(tx, 'phone');

    const before = ctx.listHistories(tx);
    const late = ctx.take(tx, 'laptop', first);

    return { before, late, after: ctx.listHistories(tx) };
  });

  expect(result.late).toStrictEqual({ kind: 'later-sign-in-won' });
  expect(result.after).toStrictEqual(result.before);
});

test('it refuses a sign-in that waited while another device took the account', () => {
  const ctx = setupTest();

  expect(() =>
    ctx.withGame('game.db', (tx) => {
      const caller = { accountID: 'ada', sessionID: null };
      const phone = ctx.signIn(tx, 'phone');
      const ticket = createSignInNumber(tx, caller, phone.ticket.signInNumber, 42);

      return takeDevice(
        tx,
        caller,
        { deviceID: 'laptop', signInNumber: ticket.signInNumber, histories: [] },
        { ...ctx.ports, observed: 0 },
      );
    }),
  ).toThrow('UNAUTHORIZED');
});

test('it refuses a sign-in number that was never given out', () => {
  const ctx = setupTest();

  expect(() =>
    ctx.withGame('game.db', (tx) => {
      ctx.signIn(tx, 'laptop');

      return ctx.take(tx, 'laptop', 2);
    }),
  ).toThrow('BAD_REQUEST');
});

test('it leaves the source attached and unchanged when its copy is taken', () => {
  const ctx = setupTest();

  const source = ctx.withGame('source.db', (tx) => {
    const id = ctx.create(tx, 'Ada');

    ctx.signIn(tx, 'laptop');
    ctx.playFight(tx, 'laptop', id, true);

    return { id, histories: ctx.listHistories(tx), opened: ctx.open(tx, 'laptop', id) };
  });

  ctx.copyDetached('source.db', 'copy.db');
  ctx.withGame('copy.db', (tx) => ctx.signIn(tx, 'phone'));

  expect(
    ctx.withGame('source.db', (tx) => ({
      id: source.id,
      histories: ctx.listHistories(tx),
      opened: ctx.open(tx, 'laptop', source.id),
    })),
  ).toStrictEqual(source);
});

// 78
test.each([
  { title: 'a QA account 20 times', isQA: true, secondLater: 140_000 },
  { title: 'any other account once', isQA: false, secondLater: 121_000 },
])('it fills the time of $title as fast as real time, from the takeover on', (row) => {
  const ctx = setupTest();

  const [taken, repeated] = ctx.withGame('game.db', (tx) => {
    const ticket = createSignInNumber(tx, ctx.player, 0, 0);

    const takeAt = (nowMs: number) =>
      takeDevice(
        tx,
        ctx.player,
        { deviceID: 'phone', signInNumber: ticket.signInNumber, histories: [] },
        {
          ...ctx.ports,
          dayLimitMs: 86_400_000,
          now: () => nowMs,
          observed: 0,
          isQA: row.isQA,
        },
      );

    return [takeAt(60_000), takeAt(61_000)];
  });

  expect([taken, repeated]).toStrictEqual([
    { kind: 'taken', restoredToMs: null, timeLeftMs: 120_000 },
    { kind: 'taken', restoredToMs: null, timeLeftMs: row.secondLater },
  ]);
});

test('it refuses the sign-in number that the detached copy was saved with', () => {
  const ctx = setupTest();

  const source = ctx.withGame('source.db', (tx) => {
    const id = ctx.create(tx, 'Ada');
    const number = ctx.signIn(tx, 'laptop').ticket.signInNumber;

    ctx.playFight(tx, 'laptop', id, true);

    return { number, histories: ctx.listHistories(tx) };
  });

  ctx.copyDetached('source.db', 'copy.db');

  expect(
    ctx.withGame('copy.db', (tx) => ({
      answer: ctx.take(tx, 'phone', source.number),
      histories: ctx.listHistories(tx),
    })),
  ).toStrictEqual({ answer: { kind: 'later-sign-in-won' }, histories: source.histories });
});
