import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import type { ReplayParts } from '@vers/replay/core';
import { createChainPlayer, createFightPlayer, startReplay } from '@vers/replay/core';
import { buildChains, playChains as record, runReplay } from '@vers/rules/fixtures';
import { readRules } from '../read-rules';
import { runRulesBuild } from '../run-rules-build';

test('it plays the supplied chains through the replay code and identifies the first difference', async () => {
  const file = await runRulesBuild();
  const rules = await readRules(file.source);

  const chains = record(rules, buildChains()).chains;
  const playChains = createChainPlayer(readRules);

  await expect(playChains(file, chains)).resolves.toStrictEqual({ kind: 'match' });

  const changed: typeof chains = chains.map((chain) =>
    chain.input.name === 'starter' ? { ...chain, result: [{ refused: 'malformed' }] } : chain,
  );

  await expect(playChains(file, changed)).resolves.toStrictEqual({
    kind: 'differs',
    chain: 'starter',
  });

  await expect(playChains({ ...file, source: `${file.source} ` }, chains)).resolves.toStrictEqual({
    kind: 'stopped',
  });

  const source = 'export const nothing=1;';

  await expect(
    playChains(
      { source, hash: new Bun.CryptoHasher('sha256').update(source).digest('hex') },
      chains,
    ),
  ).resolves.toStrictEqual({ kind: 'stopped' });
});

test('it stops before the replay importer sees changed bytes', async () => {
  const file = await runRulesBuild();

  const calls: Array<string> = [];

  const playChains = createChainPlayer((source) => {
    calls.push(source);

    return readRules(source);
  });

  await expect(playChains({ ...file, source: `${file.source} ` }, [])).resolves.toStrictEqual({
    kind: 'stopped',
  });

  expect(calls).toHaveLength(0);
});

test('it keeps the last slot until the thread exits and replaces it after a crash', async () => {
  const exiting = Promise.withResolvers<void>();
  const ending = Promise.withResolvers<void>();
  let opened = 0;
  const calls = Promise.withResolvers<Parameters<ReplayParts['link']['open']>[0]>();

  const running = await startReplay({
    clock: { now: Date.now },
    threads: 1,
    link: {
      open: (service) => {
        calls.resolve(service);

        return Promise.resolve({ stop: () => Promise.resolve() });
      },
    },
    openThread: () => {
      opened += 1;

      return {
        play: () => Promise.resolve({ kind: 'busy' }),
        playChains: () => {
          if (opened === 1) {
            return Promise.reject(new Error('worker exited'));
          }

          return Promise.resolve({ kind: 'match' } as const);
        },
        end: () => {
          ending.resolve();

          return exiting.promise;
        },
      };
    },
  });

  const replay = await calls.promise;

  const check = () => replay.playChains({ source: '', hash: '' }, []);
  const first = check();

  await ending.promise;

  await expect(check()).resolves.toStrictEqual({ kind: 'busy' });

  expect(opened).toBe(1);

  exiting.resolve();

  await expect(first).resolves.toStrictEqual({ kind: 'stopped' });
  await expect(check()).resolves.toStrictEqual({ kind: 'match' });

  expect(opened).toBe(2);

  await running.stop();
});

test('it interrupts both occupied slots once and waits for shutdown', async () => {
  const calls = Promise.withResolvers<Parameters<ReplayParts['link']['open']>[0]>();
  const exit = Promise.withResolvers<void>();
  let ends = 0;

  const running = await startReplay({
    clock: { now: Date.now },
    threads: 2,
    link: {
      open: (service) => {
        calls.resolve(service);

        return Promise.resolve({ stop: () => Promise.resolve() });
      },
    },
    openThread: () => ({
      play: () => Promise.resolve({ kind: 'busy' }),
      playChains: () => new Promise(() => {}),
      end: () => {
        ends += 1;

        return exit.promise;
      },
    }),
  });

  const replay = await calls.promise;

  const check = () => replay.playChains({ source: '', hash: '' }, []);
  const first = check();
  const second = check();

  await expect(check()).resolves.toStrictEqual({ kind: 'busy' });

  const shutdown = running.stop();

  await expect(check()).resolves.toStrictEqual({ kind: 'busy' });

  expect(ends).toBe(2);

  exit.resolve();

  await shutdown;

  await expect(first).resolves.toStrictEqual({ kind: 'stopped' });
  await expect(second).resolves.toStrictEqual({ kind: 'stopped' });

  expect(ends).toBe(2);
});

test('it proves a recorded stage from settled records and rejects changed evidence', async () => {
  const rulesFile = await runRulesBuild();
  const rules = await readRules(rulesFile.source);

  const input = buildChains().find((chain) => chain.name === 'starter');

  if (!input) {
    throw new Error('Missing starter');
  }

  const replay = runReplay(rules, input);
  const opening = replay.opening;
  const closing = replay.closing;
  const steps = replay.steps;
  const [first] = steps;
  const node = input.facts.find((fact) => fact.kind === 'revealed-node');

  if (!first || !node) {
    throw new Error('Missing step or node');
  }

  const play = createFightPlayer(readRules);

  const settled = {
    avatarID: input.avatarID,
    mapSeed: input.mapSeed,
    core: null,
    entryID: null,
    openEntryID: null,
    records: [
      { key: { kind: 'node', id: '1_0' }, value: { shape: 6, starts: 1, isCleared: true } },
    ],
    xp: 0,
    level: 1,
  };

  const start = {
    rulesFile,
    settled,
    stageKey: null,
    entry: {
      ...opening,
      nodes: input.facts.filter((fact) => fact.kind === 'revealed-node').slice(0, 1),
      gear: [],
      content: input.content,
      steps: [],
    },
  };

  const opened = await play(start);

  if (opened.kind !== 'proved') {
    throw new Error('Start failed');
  }

  expect(opened.state.records).toStrictEqual([...settled.records, ...opening.stated.puts]);
  expect(opened.figures).toStrictEqual([]);
  expect(opened.drops).toStrictEqual([]);

  const entry = { ...closing, nodes: [], gear: [], content: input.content, steps };
  const close = { rulesFile, settled: opened.state, stageKey: new Uint8Array(32), entry };

  const proof = await play(close);

  expect(proof).toMatchObject({
    kind: 'proved',
    state: {
      entryID: closing.id,
      core: closing.stated.core,
      records: [...settled.records, ...closing.stated.puts],
      xp: 35,
      level: 1,
    },
    figures: [{ name: 'fight/kills', subject: 'wolf', amount: 1 }],
    drops: [{ kind: 'item', item: { id: `${closing.id}:0:rusty-sword` } }],
  });

  const body = closing.body;

  if (body === null || typeof body !== 'object' || !('lastStepID' in body)) {
    throw new Error('Missing last step');
  }

  const wrong = 'f'.repeat(64);

  for (const change of [
    { result: wrong },
    { playedMs: closing.playedMs + 1 },
    { role: 'opens' as const },
    { steps: steps.slice(1) },
    { steps: [first, ...steps] },
    { steps: steps.with(0, { ...first, result: wrong }) },
    { body: { ...body, lastStepID: wrong } },
  ]) {
    await expect(play({ ...close, entry: { ...entry, ...change } })).resolves.toMatchObject({
      kind: 'differs',
    });
  }

  await expect(play({ ...start, entry: { ...start.entry, facts: [] } })).resolves.toMatchObject({
    kind: 'differs',
  });

  await expect(
    play({
      ...start,
      entry: {
        ...start.entry,
        nodes: [{ ...node, contentsRoll: node.contentsRoll + 1 }],
      },
    }),
  ).resolves.toMatchObject({ kind: 'differs' });

  await expect(play({ ...close, entry: { ...entry, body: null } })).resolves.toStrictEqual({
    kind: 'differs',
    differences: [{ path: 'refused', proved: 'malformed', sent: null }],
  });

  await expect(play({ ...close, rulesFile: { ...rulesFile, hash: wrong } })).resolves.toStrictEqual(
    { kind: 'stopped', reason: 'file-broken' },
  );
});

test('it answers differs once two threads have played the fight and exited', async () => {
  const input = buildChains().find((chain) => chain.name === 'starter');

  assert.ok(input);

  const rulesFile = await runRulesBuild();
  const rules = await readRules(rulesFile.source);

  const replay = runReplay(rules, input);
  const calls = Promise.withResolvers<Parameters<ReplayParts['link']['open']>[0]>();
  let opened = 0;
  let ended = 0;

  const running = await startReplay({
    clock: { now: Date.now },
    threads: 1,
    link: {
      open: (service) => {
        calls.resolve(service);

        return Promise.resolve({ stop: () => Promise.resolve() });
      },
    },
    openThread: () => {
      opened += 1;

      return {
        play: createFightPlayer(readRules),
        playChains: createChainPlayer(readRules),
        end: () => {
          ended += 1;

          return Promise.resolve();
        },
      };
    },
  });

  const service = await calls.promise;

  const proof = await service.play({
    rulesFile,
    stageKey: null,
    settled: {
      avatarID: input.avatarID,
      mapSeed: input.mapSeed,
      core: null,
      entryID: null,
      openEntryID: null,
      records: [],
      xp: 0,
      level: 1,
    },
    entry: {
      ...replay.opening,
      result: '0'.repeat(64),
      nodes: input.facts.filter((fact) => fact.kind === 'revealed-node').slice(0, 1),
      gear: [],
      content: input.content,
      steps: [],
    },
  });

  expect(proof).toStrictEqual({
    kind: 'differs',
    differences: [{ path: 'result', proved: replay.opening.result, sent: '0'.repeat(64) }],
  });

  expect(opened).toBe(2);
  expect(ended).toBe(2);

  await running.stop();
});
