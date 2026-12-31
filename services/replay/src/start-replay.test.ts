import { expect, mock, onTestFinished, spyOn, test } from 'bun:test';
import type { SentProof } from '@vers/replay-contract';
import { startReplay } from './start-replay';
import type { Fight, FightThread, ReplayCalls } from './types';

async function setupTest() {
  const plays: Array<() => Promise<SentProof>> = [];
  const events: Array<string> = [];
  const calls = Promise.withResolvers<ReplayCalls>();

  const running = await startReplay({
    clock: { now: Date.now },
    threads: 1,
    link: {
      open: (service) => {
        calls.resolve(service);

        return Promise.resolve({ stop: () => Promise.resolve() });
      },
    },
    openThread: (): FightThread => {
      events.push('opened');

      return {
        play: () => plays.shift()?.() ?? Promise.reject(new Error('Unexpected run')),
        playChains: () => Promise.resolve({ kind: 'match' }),
        end: () => {
          events.push('exited');

          return Promise.resolve();
        },
      };
    },
  });

  const log = spyOn(console, 'info').mockImplementation(mock<() => void>());

  onTestFinished(async () => {
    log.mockRestore();

    await running.stop();
  });

  const hash = '0'.repeat(64);

  const fight: Fight = {
    settled: {
      entryID: null,
      openEntryID: null,
      avatarID: 'ada',
      mapSeed: 1,
      core: null,
      records: [],
      xp: 0,
      level: 1,
    },
    entry: {
      id: hash,
      avatarID: 'ada',
      historyID: 'history',
      previousID: 'history',
      version: 1,
      kind: 'open-stage',
      role: 'opens',
      body: null,
      facts: [],
      playedMs: 0,
      result: hash,
      stated: { core: null, pay: null, puts: [] },
      deviceAtMs: 1,
      steps: [],
      nodes: [],
      gear: [],
      content: {},
    },
    stageKey: null,
    rulesFile: { hash, source: '' },
  };

  const proved: SentProof = {
    kind: 'proved',
    state: fight.settled,
    figures: [],
    drops: [],
    worn: [],
  };

  const differs: SentProof = {
    kind: 'differs',
    differences: [{ path: 'playedMs', proved: 1, sent: 2 }],
  };

  const service = await calls.promise;

  return { differs, events, fight, log, plays, proved, running, service };
}

test('it proves a fight that differed once and then matched, and logs what differed', async () => {
  const ctx = await setupTest();

  ctx.plays.push(
    () => Promise.resolve(ctx.differs),
    () => Promise.resolve(ctx.proved),
  );

  const proof = await ctx.service.play(ctx.fight);

  expect(proof).toStrictEqual(ctx.proved);
  expect(ctx.events).toStrictEqual(['opened', 'exited', 'opened', 'exited']);

  expect(ctx.log).toHaveBeenCalledExactlyOnceWith(
    'Fight differed once, then matched',
    ctx.fight.entry.id,
    [{ path: 'playedMs', proved: 1, sent: 2 }],
  );
});

test('it answers with what the second run found when both differ', async () => {
  const ctx = await setupTest();

  const second: SentProof = {
    kind: 'differs',
    differences: [{ path: 'stated.core', proved: 'one', sent: 'two' }],
  };

  ctx.plays.push(
    () => Promise.resolve(ctx.differs),
    () => Promise.resolve(second),
  );

  const proof = await ctx.service.play(ctx.fight);

  expect(proof).toStrictEqual(second);
  expect(ctx.log).not.toHaveBeenCalled();
});

test('it answers stopped when the second run crashes, so the game holds nothing', async () => {
  const ctx = await setupTest();

  ctx.plays.push(
    () => Promise.resolve(ctx.differs),
    () => Promise.reject(new Error('Worker exited')),
  );

  const proof = await ctx.service.play(ctx.fight);

  expect(proof).toStrictEqual({ kind: 'stopped', reason: 'crashed' });
});

test('it plays a fight that matches once', async () => {
  const ctx = await setupTest();

  ctx.plays.push(() => Promise.resolve(ctx.proved));

  const proof = await ctx.service.play(ctx.fight);

  expect(proof).toStrictEqual(ctx.proved);
  expect(ctx.events).toStrictEqual(['opened', 'exited']);
});

test('it keeps its slot between the two runs', async () => {
  const ctx = await setupTest();

  const second = Promise.withResolvers<SentProof>();
  const started = Promise.withResolvers<void>();

  ctx.plays.push(
    () => Promise.resolve(ctx.differs),
    () => {
      started.resolve();

      return second.promise;
    },
  );

  const first = ctx.service.play(ctx.fight);

  await started.promise;

  const other = await ctx.service.play(ctx.fight);

  expect(other).toStrictEqual({ kind: 'busy' });

  second.resolve(ctx.proved);

  await expect(first).resolves.toStrictEqual(ctx.proved);
});

test('it opens no second thread once the service has stopped', async () => {
  const ctx = await setupTest();

  const first = Promise.withResolvers<SentProof>();

  ctx.plays.push(() => first.promise);

  const proof = ctx.service.play(ctx.fight);

  first.resolve(ctx.differs);

  await ctx.running.stop();

  await expect(proof).resolves.toStrictEqual({ kind: 'stopped', reason: 'crashed' });

  expect(ctx.events).toStrictEqual(['opened', 'exited']);
});
