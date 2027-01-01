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
import type { ChainsAnswer } from './types';

async function setupTest() {
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  invariant(opened.kind === 'opened');

  const replies: Array<ChainsAnswer> = [];
  const faults: Array<unknown> = [];
  const timers: Array<() => void> = [];

  const game = await startGame({
    link: { open: () => Promise.resolve({ stop: () => Promise.resolve() }) },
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
    limits: {},
    dayLimitMs: null,
    clock: {
      now: () => 42,
      schedule: (fire) => {
        timers.push(fire);

        return () => {};
      },
    },
    random: unbuilt,
    reportError: (error) => {
      faults.push(error);
    },
  });

  onTestFinished(() => game.stop());

  const chains = buildChains().map((input) => ({ input, result: [] }));

  const addVersion = () =>
    game.addVersion({
      checkedAgainst: null,
      rulesFile: {
        hash: 'first',
        source: 'source of first',
        results: { shape: 1, lowestAppNumber: 2, chains, lastStates: {} },
      },
      content: { kind: 'released', document: buildContent() },
    });

  const fireTimers = () => {
    for (const fire of timers.splice(0)) {
      fire();
    }
  };

  return { addVersion, faults, fireTimers, replies };
}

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
