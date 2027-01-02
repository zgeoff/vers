import { expect, test } from 'bun:test';
import { createGearScenario } from '../test-utils/create-gear-scenario';
import { readSettledFights } from './read-settled-fights';

function setupTest() {
  const scenario = createGearScenario();
  const start = () => scenario.writeEntry({ kind: 'open-stage', role: 'opens', facts: [] });

  const close = (end: 'ended' | 'left') =>
    scenario.writeEntry({
      kind: 'close-stage',
      role: 'closes',
      facts: [],
      body: { stageID: '0_0:0:0', lastStepID: null, end, atMs: 1 },
    });

  const choose = () => scenario.writeEntry({ kind: 'choose-skill', role: 'other', facts: [] });

  return {
    avatarID: scenario.avatarID,
    choose,
    close,
    read: (afterID: string | null) => readSettledFights(scenario.file.read, afterID),
    send: scenario.send,
    settle: () => {
      scenario.settleAll({});
    },
    start,
  };
}

test('it tells how each settled fight ended, and leaves out the one that goes on', () => {
  const ctx = setupTest();
  const won = ctx.start();
  const wonClose = ctx.close('ended');
  const replaced = ctx.start();
  const left = ctx.start();
  const choice = ctx.choose();
  const leftClose = ctx.close('left');
  const open = ctx.start();

  ctx.send([won, wonClose, replaced, left, choice, leftClose, open]);
  ctx.settle();

  const fights = [
    { entryID: won.entry.id, avatarID: ctx.avatarID, end: 'ended' as const },
    { entryID: replaced.entry.id, avatarID: ctx.avatarID, end: 'replaced' as const },
    { entryID: left.entry.id, avatarID: ctx.avatarID, end: 'left' as const },
  ].toSorted((one, other) => (one.entryID < other.entryID ? -1 : 1));

  expect(ctx.read(null)).toStrictEqual({ fights, nextID: null });
});

test('it leaves out a fight whose close waits for its proof', () => {
  const ctx = setupTest();

  ctx.send([ctx.start()]);
  ctx.settle();
  ctx.send([ctx.close('left')]);

  expect(ctx.read(null)).toStrictEqual({ fights: [], nextID: null });
});

test('it gives 500 fights to a page, and the rest after the last one', () => {
  const ctx = setupTest();

  // each start replaces the one before it, and the last one goes on
  const starts = Array.from({ length: 502 }, () => ctx.start());

  ctx.send(starts.slice(0, 251));
  ctx.send(starts.slice(251));
  ctx.settle();

  const first = ctx.read(null);
  const second = ctx.read(first.nextID);
  const ids = [...first.fights, ...second.fights].map((fight) => fight.entryID);

  expect([first.fights.length, second.fights.length, second.nextID]).toStrictEqual([500, 1, null]);

  expect(ids).toStrictEqual(
    starts
      .slice(0, -1)
      .map((start) => start.entry.id)
      .toSorted(),
  );
});
