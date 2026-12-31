import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildEntry } from '@vers/chain';
import { openFile } from '@vers/sqlite';
import type { Tx } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { createAvatar } from './create-avatar';
import { deliver } from './deliver';
import { createSignInNumber, openAvatar, readWriter, takeDevice } from './open-avatar';
import { play } from './storage/play';
import { gameShape } from './tables';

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
    readVersion: () => {
      throw new Error('Unexpected open stage');
    },
    admit: () => null,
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

  const signIn = (tx: Tx, deviceID: string) => {
    const observed = readWriter(tx, player)?.sign_in_number ?? 0;
    const ticket = createSignInNumber(tx, player, observed, 42);

    return { ticket, answer: take(tx, deviceID, ticket.signInNumber) };
  };

  const take = (tx: Tx, deviceID: string, signInNumber: number) =>
    takeDevice(
      tx,
      player,
      { deviceID, signInNumber, histories: [] },
      { ...ports, observed: readWriter(tx, player)?.sign_in_number ?? 0 },
    );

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
    withGame,
    signIn,
    take,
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

test('it refuses a second device while the first one is attached', () => {
  const ctx = setupTest();

  const source = ctx.withGame('source.db', (tx) => {
    const id = ctx.create(tx, 'Ada');

    ctx.signIn(tx, 'laptop');
    ctx.playFight(tx, 'laptop', id, true);

    return { id, histories: ctx.listHistories(tx), opened: ctx.open(tx, 'laptop', id) };
  });

  const second = ctx.withGame('source.db', (tx) => ({
    answer: ctx.signIn(tx, 'phone').answer,
    histories: ctx.listHistories(tx),
    opened: ctx.open(tx, 'laptop', source.id),
  }));

  expect(second).toStrictEqual({
    answer: { kind: 'later-sign-in-won' },
    histories: source.histories,
    opened: source.opened,
  });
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

test('it changes nothing when a detached copy still has an open fight', () => {
  const ctx = setupTest();

  const source = ctx.withGame('source.db', (tx) => {
    const ids = [ctx.create(tx, 'Ada'), ctx.create(tx, 'Bea')] as const;

    ctx.signIn(tx, 'laptop');
    ctx.playFight(tx, 'laptop', ids[0], true);
    ctx.playFight(tx, 'laptop', ids[1], false);

    return ctx.listHistories(tx);
  });

  ctx.copyDetached('source.db', 'copy.db');

  expect(() => ctx.withGame('copy.db', (tx) => ctx.signIn(tx, 'phone'))).toThrow(
    'Expected an idle copy',
  );

  expect(ctx.withGame('copy.db', ctx.listHistories)).toStrictEqual(source);
});
