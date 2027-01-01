import { expect, onTestFinished, test } from 'bun:test';
import { buildChains, buildContent } from '@vers/rules/fixtures';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { gameShape } from '../tables';
import type { AddVersion, ChainsAnswer, Replay } from '../types';
import { createVersionAdmission } from './create-version-admission';
import { createVersionStore } from './create-version-store';

function setupTest() {
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  invariant(opened.kind === 'opened');
  onTestFinished(opened.file.close);

  const store = createVersionStore(opened.file, 3);
  const chains = buildChains().map((input) => ({ input, result: [] }));
  const replies: Array<ChainsAnswer> = [];
  const calls: Array<Parameters<Replay['playChains']>> = [];
  const delays: Array<number> = [];

  const pending = new Set<() => ReturnType<AddVersion>>();

  const admission = createVersionAdmission({
    store,
    now: () => 42,
    replay: {
      playChains(...args) {
        calls.push(args);

        return Promise.resolve(replies.shift() ?? { kind: 'match' });
      },
    },
    schedule(delayMs, retry) {
      delays.push(delayMs);
      pending.add(retry);

      return () => {
        pending.delete(retry);
      };
    },
  });

  return {
    admission,
    calls,
    delays,
    pending,
    replies,
    store,
    buildImage: (hash: string): Parameters<AddVersion>[0] => ({
      checkedAgainst: null,
      rulesFile: {
        hash,
        source: `source of ${hash}`,
        results: { shape: 1, lowestAppNumber: 2, chains, lastStates: {} },
      },
      content: { kind: 'released', document: buildContent() },
    }),
    readNumbers() {
      const notHeld = { held_at_ms: null, hold_started_at_ms: null, hold_ended_at_ms: null };

      return store.readVersions(notHeld, null, 42).map((version) => version.number);
    },
    runNext() {
      const [retry] = pending;

      invariant(retry);

      pending.delete(retry);

      return retry();
    },
  };
}

test('it adds an image after its chains match', async () => {
  const ctx = setupTest();
  const image = ctx.buildImage('first');

  const answer = await ctx.admission.run(image);

  expect({ answer, calls: ctx.calls }).toStrictEqual({
    answer: { kind: 'added', number: 1, contentVersion: '1' },
    calls: [[{ hash: 'first', source: 'source of first' }, image.rulesFile?.results.chains ?? []]],
  });
});

test('it adds the same image only once', async () => {
  const ctx = setupTest();

  await ctx.admission.run(ctx.buildImage('first'));

  const repeat = await ctx.admission.run(ctx.buildImage('first'));

  expect([repeat, ctx.calls.length]).toStrictEqual([{ kind: 'unchanged', number: 1 }, 1]);
});

test('it plays no chains again for a file that the game already holds', async () => {
  const ctx = setupTest();

  await ctx.admission.run(ctx.buildImage('first'));
  await ctx.admission.run(ctx.buildImage('second'));

  const result = await ctx.admission.run(ctx.buildImage('first'));

  expect([result, ctx.calls.map(([file]) => file.hash)]).toStrictEqual([
    { kind: 'added', number: 3, contentVersion: '1' },
    ['first', 'second'],
  ]);
});

test('it plays no chains for content alone', async () => {
  const ctx = setupTest();

  await ctx.admission.run(ctx.buildImage('first'));

  const result = await ctx.admission.run({
    checkedAgainst: 1,
    rulesFile: null,
    content: { kind: 'published', document: { ...buildContent(), counted: [] } },
  });

  expect([result, ctx.calls.length]).toStrictEqual([
    { kind: 'added', number: 2, contentVersion: '2' },
    1,
  ]);
});

test('it remembers the content of a release that changes nothing live', async () => {
  const ctx = setupTest();
  const document = { ...buildContent(), drops: [] };

  await ctx.admission.run(ctx.buildImage('first'));

  await ctx.admission.run({
    checkedAgainst: 1,
    rulesFile: null,
    content: { kind: 'published', document },
  });

  const result = await ctx.admission.run({
    checkedAgainst: 2,
    rulesFile: null,
    content: { kind: 'released', document },
  });

  expect([result, ctx.store.readReleased()]).toStrictEqual([
    { kind: 'unchanged', number: 2 },
    document,
  ]);
});

test('it adds no version and stops trying when a chain differs', async () => {
  const ctx = setupTest();

  ctx.replies.push({ kind: 'differs', chain: 'win' });

  const result = await ctx.admission.run(ctx.buildImage('first'));

  expect([result, ctx.readNumbers(), ctx.delays]).toStrictEqual([
    { kind: 'chain-differs', chain: 'win' },
    [],
    [],
  ]);
});

test.each([
  ['busy', [1000, 1000]],
  ['unknown', [1000, 2000, 4000, 8000, 16_000, 32_000, 64_000, 128_000, 256_000, 300_000, 300_000]],
  ['stopped', [60_000, 120_000, 240_000, 480_000, 960_000, 1_920_000, 3_600_000, 3_600_000]],
] as const)('it waits through %s until a retry matches', async (kind, delays) => {
  const ctx = setupTest();

  ctx.replies.push(...delays.map(() => ({ kind })));

  const first = await ctx.admission.run(ctx.buildImage('first'));

  const waitMs = ctx.admission.readRetryMs();

  for (const _ of delays) {
    await ctx.runNext();
  }

  expect({
    first,
    waitMs,
    delays: ctx.delays,
    numbers: ctx.readNumbers(),
    pending: ctx.pending.size,
  }).toStrictEqual({
    first: { kind: 'not-checked' },
    waitMs: delays[0],
    delays: [...delays],
    numbers: [1],
    pending: 0,
  });
});

test('it leaves the live version in place while the next one waits', async () => {
  const ctx = setupTest();

  await ctx.admission.run(ctx.buildImage('first'));

  ctx.replies.push({ kind: 'busy' });

  await ctx.admission.run(ctx.buildImage('second'));

  expect(ctx.readNumbers()).toStrictEqual([1]);
});

test('it cancels a scheduled check on shutdown', async () => {
  const ctx = setupTest();

  ctx.replies.push({ kind: 'busy' });

  await ctx.admission.run(ctx.buildImage('first'));

  ctx.admission.stop();

  expect(ctx.pending.size).toBe(0);
});

test('it shares one check between equal attempts and ignores a match after shutdown', async () => {
  const ctx = setupTest();
  const first = ctx.admission.run(ctx.buildImage('first'));
  const second = ctx.admission.run(ctx.buildImage('first'));

  ctx.admission.stop();

  expect([await first, await second, ctx.calls.length, ctx.readNumbers()]).toStrictEqual([
    { kind: 'not-checked' },
    { kind: 'not-checked' },
    1,
    [],
  ]);
});

test('it adds different versions one at a time', async () => {
  const ctx = setupTest();

  const results = await Promise.all([
    ctx.admission.run(ctx.buildImage('first')),
    ctx.admission.run(ctx.buildImage('second')),
    ctx.admission.run(ctx.buildImage('third')),
  ]);

  expect(results).toStrictEqual([
    { kind: 'added', number: 1, contentVersion: '1' },
    { kind: 'added', number: 2, contentVersion: '1' },
    { kind: 'added', number: 3, contentVersion: '1' },
  ]);
});

test('it drops a waiting check when another version arrives', async () => {
  const ctx = setupTest();

  ctx.replies.push({ kind: 'busy' });

  await ctx.admission.run(ctx.buildImage('first'));

  const result = await ctx.admission.run(ctx.buildImage('second'));

  expect([result, ctx.pending.size]).toStrictEqual([
    { kind: 'added', number: 1, contentVersion: '1' },
    0,
  ]);
});

test('it keeps a waiting check when a later one is out of date', async () => {
  const ctx = setupTest();

  await ctx.admission.run(ctx.buildImage('first'));

  ctx.replies.push({ kind: 'busy' });

  await ctx.admission.run(ctx.buildImage('second'));

  const late = await ctx.admission.run({ checkedAgainst: 7, rulesFile: null, content: null });

  await ctx.runNext();

  expect([late, ctx.readNumbers()]).toStrictEqual([{ kind: 'stale', live: 1 }, [2, 1]]);
});

test('it keeps one timer and reports a chain that differs on a later attempt', async () => {
  const ctx = setupTest();

  ctx.replies.push(
    { kind: 'unknown' },
    { kind: 'unknown' },
    { kind: 'busy' },
    { kind: 'unknown' },
    { kind: 'differs', chain: 'win' },
  );

  await ctx.admission.run(ctx.buildImage('first'));

  const early = await ctx.admission.run(ctx.buildImage('first'));

  await ctx.runNext();
  await ctx.runNext();
  await ctx.runNext();

  const result = await ctx.runNext();

  expect([early, result, ctx.delays, ctx.pending.size, ctx.readNumbers()]).toStrictEqual([
    { kind: 'not-checked' },
    { kind: 'chain-differs', chain: 'win' },
    [1000, 2000, 1000, 1000],
    0,
    [],
  ]);
});
