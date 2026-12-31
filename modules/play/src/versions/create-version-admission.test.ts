import { expect, test } from 'bun:test';
import { buildChains, buildContent } from '@vers/rules/fixtures';
import type { AddVersion, BuiltRulesFile, ChainsAnswer, Replay, RulesVersion } from '../types';
import { createVersionAdmission } from './create-version-admission';

function setupTest() {
  const chains = buildChains().map((input) => ({ input, result: [] }));

  const rulesFile: BuiltRulesFile = {
    hash: 'image-hash',
    source: 'image-source',
    results: { shape: 1, lowestAppNumber: 2, chains, lastStates: {} },
  };

  const replies: Array<ChainsAnswer> = [];
  const calls: Array<Parameters<Replay['playChains']>> = [];

  const replay: Pick<Replay, 'playChains'> = {
    playChains(...args) {
      calls.push(args);

      return Promise.resolve(replies.shift() ?? { kind: 'match' });
    },
  };

  const delays: Array<number> = [];

  const pending = new Set<() => ReturnType<AddVersion>>();

  const versions: Array<RulesVersion> = [];
  const content = buildContent();

  const parts: Parameters<typeof createVersionAdmission>[0] = {
    rulesFile,
    content,
    replay,
    readVersion: () => versions[0] ?? null,
    writeVersion(version) {
      versions.push(version);
    },
    schedule(delayMs, retry) {
      delays.push(delayMs);
      pending.add(retry);

      return () => {
        pending.delete(retry);
      };
    },
  };

  const admission = createVersionAdmission(parts);

  const runNext = () => {
    const [retry] = pending;

    if (!retry) {
      throw new Error('Missing retry');
    }

    pending.delete(retry);

    return retry();
  };

  return { parts, admission, calls, chains, delays, pending, replies, runNext, versions };
}

test('it admits the image once and only accepts its version', async () => {
  const ctx = setupTest();

  const first = await ctx.admission.run();
  const repeat = await ctx.admission.run();

  expect({
    first,
    repeat,
    calls: ctx.calls,
    versions: ctx.admission.readVersions(),
    known: ctx.admission.checkDelivery(1),
    missing: ctx.admission.checkDelivery(2),
  }).toStrictEqual({
    first: { kind: 'added', number: 1, contentVersion: '1' },
    repeat: { kind: 'unchanged', number: 1 },
    calls: [[{ hash: 'image-hash', source: 'image-source' }, ctx.chains]],
    versions: [
      {
        number: 1,
        contentVersion: '1',
        fileHash: 'image-hash',
        lowestAppNumber: 2,
        goodForMs: 259_200_000,
      },
    ],
    known: null,
    missing: { kind: 'wait', reason: 'version-not-known-yet', retryAfterMs: 1000 },
  });
});

test('it keeps a differing chain out of news and stops retrying', async () => {
  const ctx = setupTest();

  ctx.replies.push({ kind: 'differs', chain: 'win' });

  const result = await ctx.admission.run();

  expect([result, ctx.admission.readVersions(), ctx.delays]).toStrictEqual([
    { kind: 'chain-differs', chain: 'win' },
    [],
    [],
  ]);
});

test.each([
  ['busy', [1000, 1000]],
  ['unknown', [10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000]],
  ['stopped', [60_000, 120_000, 240_000, 480_000, 960_000, 1_920_000, 3_600_000, 3_600_000]],
] as const)('it waits through %s until a retry matches', async (kind, delays) => {
  const ctx = setupTest();

  ctx.replies.push(...delays.map(() => ({ kind })));

  const first = await ctx.admission.run();

  const versions = ctx.admission.readVersions();
  const wait = ctx.admission.checkDelivery(1);

  for (const _ of delays) {
    await ctx.runNext();
  }

  expect({
    first,
    versions,
    wait,
    delays: ctx.delays,
    saved: ctx.versions.length,
    pending: ctx.pending.size,
    ready: ctx.admission.checkDelivery(1),
  }).toStrictEqual({
    first: { kind: 'not-checked' },
    versions: [],
    wait: { kind: 'wait', reason: 'version-not-known-yet', retryAfterMs: delays[0] },
    delays: [...delays],
    saved: 1,
    pending: 0,
    ready: null,
  });
});

test('it cancels a scheduled check on shutdown', async () => {
  const ctx = setupTest();

  ctx.replies.push({ kind: 'busy' });

  await ctx.admission.run();

  ctx.admission.stop();

  expect(ctx.pending.size).toBe(0);
});

test('it shares concurrent attempts and ignores a late match after stop', async () => {
  const ctx = setupTest();
  const first = ctx.admission.run();
  const second = ctx.admission.run();

  ctx.admission.stop();

  expect([await first, await second, ctx.calls.length, ctx.versions]).toStrictEqual([
    { kind: 'not-checked' },
    { kind: 'not-checked' },
    1,
    [],
  ]);
});

test('it refuses a different stored image before serving news', () => {
  const ctx = setupTest();

  ctx.versions.push({
    number: 1,
    contentVersion: '1',
    fileHash: 'other',
    lowestAppNumber: 2,
    goodForMs: 259_200_000,
  });

  expect(() => createVersionAdmission(ctx.parts)).toThrow('Stored version differs');
});

test('it keeps one timer and reports a mismatch from a later attempt', async () => {
  const ctx = setupTest();

  ctx.replies.push(
    { kind: 'unknown' },
    { kind: 'unknown' },
    { kind: 'busy' },
    { kind: 'unknown' },
    { kind: 'differs', chain: 'win' },
  );

  await ctx.admission.run();

  const early = await ctx.admission.run();

  await ctx.runNext();
  await ctx.runNext();
  await ctx.runNext();

  const result = await ctx.runNext();

  expect([early, result, ctx.delays, ctx.pending.size, ctx.admission.readVersions()]).toStrictEqual(
    [
      { kind: 'not-checked' },
      { kind: 'chain-differs', chain: 'win' },
      [10_000, 20_000, 1000, 10_000],
      0,
      [],
    ],
  );
});

test('it admits content that no shared chain was recorded with', async () => {
  const ctx = setupTest();
  const content = { ...ctx.parts.content, contentVersion: 'woods', counted: [] };
  const admission = createVersionAdmission({ ...ctx.parts, content });

  await expect(admission.run()).resolves.toStrictEqual({
    kind: 'added',
    number: 1,
    contentVersion: 'woods',
  });
});
