import { expect, test } from 'bun:test';
import type { FightToReplay, Proof } from '../types';
import { runPass } from './run-pass';

function setupTest(role: 'opens' | 'closes' = 'closes', keyAvailable = true) {
  const fight: Omit<FightToReplay, 'stageKey'> = {
    settled: {
      avatarID: 'a',
      entryID: 'open',
      openEntryID: 'open',
      mapSeed: 1,
      core: null,
      records: [],
      xp: 8,
      level: 1,
    },
    rulesFile: { hash: 'hash', source: 'source' },
    entry: {
      id: 'close',
      avatarID: 'a',
      historyID: 'history',
      previousID: 'open',
      version: 1,
      kind: 'close-stage',
      role,
      body: null,
      facts: [],
      playedMs: 1,
      result: 'result',
      deviceAtMs: 1,
      stated: { core: null, puts: [], pay: null },
      steps: [],
      nodes: [],
      gear: [],
      content: {
        contentVersion: 'v',
        gear: {
          slots: [],
          startingWeapon: [],
          skills: [{ id: 'weapon', title: 'Swing', damageMilli: 1, attackMs: 1 }],
        },
        activities: [],
        items: { rarities: [], bases: [], affixes: [], crafts: [] },
        counted: [],
        drops: [],
        encounter: {
          contentVersion: 'v',
          archetypes: [],
          pools: [{ id: 'pool', entries: [{ archetypeID: 'enemy', weight: 1 }] }],
          tuning: {
            waveCountMin: 1,
            waveCountMax: 1,
            waveSizeMin: 1,
            waveSizeMax: 1,
            difficultyScalingFactor: 1,
          },
        },
      },
    },
  };

  const proof = {
    kind: 'proved',
    state: { ...fight.settled, entryID: 'close', openEntryID: null, xp: 0 },
    figures: [],
    drops: [],
    worn: [{ itemID: 'sword', class: 'weapon' }],
  } as const;

  const saved: Array<unknown> = [];
  const replayStarted = Promise.withResolvers<Uint8Array | null>();
  const replay = Promise.withResolvers<Proof>();
  let next = true;
  let refused = false;
  const calls: Array<string> = [];

  const run = () =>
    runPass('a', {
      readNext: () => fight,
      readStageKey: () =>
        keyAvailable
          ? Promise.resolve({ kind: 'key', key: new Uint8Array([1]) })
          : Promise.resolve({ kind: 'unknown' }),
      play: (input) => {
        replayStarted.resolve(input.stageKey);
        calls.push('play');

        return replay.promise;
      },
      run: (id, work) => {
        calls.push(id);

        const writes: Array<unknown> = [];

        const result = work({
          isNext: (entryID, previousID) => next && entryID === 'close' && previousID === 'open',
          hold: (fault) => {
            writes.push(fault);
          },
          settle: (state, xp) => {
            writes.push(state, xp);
          },
          readAccount: () => ({ counts: [], economy: 'trade' }),
          submit: (batch) => {
            writes.push(batch);

            return { kind: refused ? 'refused' : 'done' };
          },
          checkReportFigures: (figures) =>
            figures.length > 199
              ? { path: 'figures.length', proved: figures.length, sent: null }
              : null,
          addReport: (report) => {
            writes.push(report);
          },
        });

        saved.push(...writes);

        next = false;

        return Promise.resolve(result);
      },
    });

  return {
    run,
    proof,
    replay,
    replayStarted,
    calls,
    saved,
    replace: () => {
      next = false;
    },
    refuse: () => {
      refused = true;
    },
  };
}

test('it writes a loss to zero, one empty mint and report in order, then ignores a duplicate', async () => {
  const ctx = setupTest();

  ctx.replay.resolve(ctx.proof);

  await expect(ctx.run()).resolves.toBe('settled');
  await expect(ctx.run()).resolves.toBe('moved');

  expect(ctx.saved).toStrictEqual([
    ctx.proof.state,
    -8,
    { key: 'close', moves: [{ kind: 'mint', to: 'a', items: [], counts: [] }] },
    {
      entry: expect.objectContaining({ id: 'close' }),
      figures: [],
      worn: [{ itemID: 'sword', class: 'weapon', lentBy: null }],
      xp: 0,
      economy: 'trade',
    },
  ]);
});

test('it keeps the owner free during replay and drops late proof after replacement', async () => {
  const ctx = setupTest();
  const pass = ctx.run();

  await expect(ctx.replayStarted.promise).resolves.toStrictEqual(new Uint8Array([1]));

  expect(ctx.calls).toStrictEqual(['play']);

  ctx.replace();
  ctx.replay.resolve(ctx.proof);

  await expect(pass).resolves.toBe('moved');

  expect(ctx.saved).toStrictEqual([]);
});

test('it holds a mismatch without paying', async () => {
  const ctx = setupTest();
  const fault = { kind: 'differs', differences: [{ path: 'result', sent: 1, proved: 0 }] } as const;

  ctx.replay.resolve(fault);

  await expect(ctx.run()).resolves.toBe('held');

  expect(ctx.saved).toStrictEqual([fault]);
});

test('it throws inside the transaction on refused mint so no state commits', async () => {
  const ctx = setupTest();

  ctx.refuse();
  ctx.replay.resolve(ctx.proof);

  await expect(ctx.run()).rejects.toThrow();

  expect(ctx.saved).toStrictEqual([]);
});

test('it settles an open without a key, mint or report', async () => {
  const ctx = setupTest('opens', false);

  ctx.replay.resolve(ctx.proof);

  await expect(ctx.run()).resolves.toBe('settled');
  await expect(ctx.replayStarted.promise).resolves.toBeNull();

  expect(ctx.saved).toStrictEqual([ctx.proof.state, -8]);
});

test('it skips replay and the owner when a stage key is unknown', async () => {
  const ctx = setupTest('closes', false);

  await expect(ctx.run()).resolves.toBe('unknown');

  expect(ctx.calls).toStrictEqual([]);
});

test.each([
  { kind: 'busy' },
  { kind: 'unknown' },
  { kind: 'stopped', reason: 'deadline' },
] as const)('it waits without taking the owner on $kind', async (answer) => {
  const ctx = setupTest();

  ctx.replay.resolve(answer);

  await expect(ctx.run()).resolves.toBe(answer.kind);

  expect(ctx.calls).toStrictEqual(['play']);
  expect(ctx.saved).toStrictEqual([]);
});

test('it holds a figure fault before settling or minting', async () => {
  const ctx = setupTest();

  const figures = Array.from({ length: 200 }, (_, index) => ({
    name: 'fight/kills' as const,
    amount: 1,
    subject: String(index),
  }));

  ctx.replay.resolve({ ...ctx.proof, figures });

  await expect(ctx.run()).resolves.toBe('held');

  expect(ctx.saved).toStrictEqual([
    { kind: 'differs', differences: [{ path: 'figures.length', proved: 200, sent: null }] },
  ]);
});

test('it refuses a proof for another entry', async () => {
  const ctx = setupTest();

  ctx.replay.resolve({ ...ctx.proof, state: { ...ctx.proof.state, entryID: 'other' } });

  await expect(ctx.run()).rejects.toThrow();

  expect(ctx.saved).toStrictEqual([]);
});

test('it mints stored gear and grouped counts in the same close batch', async () => {
  const ctx = setupTest();

  const item = {
    id: 'blade',
    base: 'old',
    class: 'weapon',
    rarity: 'common',
    slots: 2,
    madeFrom: [],
    baseLines: [{ stat: 'fight/damage', amount: 2000 }],
    affixes: [
      { affix: 'sturdy', group: 'life', roll: 858, line: { stat: 'fight/life', amount: 8730 } },
    ],
  } as const;

  const count = { kind: 'count', count: { name: 'claw', amount: 2 }, needs: null } as const;

  ctx.replay.resolve({ ...ctx.proof, drops: [{ kind: 'item', item, needs: null }, count, count] });

  await expect(ctx.run()).resolves.toBe('settled');

  expect(ctx.saved).toStrictEqual([
    ctx.proof.state,
    -8,
    {
      key: 'close',
      moves: [{ kind: 'mint', to: 'a', items: [item], counts: [{ name: 'claw', amount: 4 }] }],
    },
    {
      entry: expect.objectContaining({ id: 'close' }),
      figures: [],
      worn: [{ itemID: 'sword', class: 'weapon', lentBy: null }],
      xp: 0,
      economy: 'trade',
    },
  ]);
});
