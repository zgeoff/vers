import { expect, onTestFinished, test } from 'bun:test';
import { getLogger } from '@logtape/logtape';
import type { ErrorEvent } from '@sentry/bun';
import { createContentVersion, makeContentDocumentLoader } from '@vers/content-registry';
import { createMockContentDocument } from '@vers/contract-activity/test-utils';
import { createDB } from '@vers/db';
import { buildStateFromSeed } from '@vers/game-utils';
import { resolveServiceURL } from '@vers/mock-services';
import { setSentryHandleForTesting, startErrorReporting } from '@vers/service-runtime';
import { createTestDB, resolveTestServiceKeyPair } from '@vers/service-test-utils/bun';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { readChainAnchors } from '../queue/read-chain-anchors';
import { readReplayProgress } from '../queue/read-replay-progress';
import { createReplayCache } from '../replay/create-replay-cache';
import { seedAppendedCheckpoints } from '../test-utils/seed-appended-checkpoints';
import { seedHonestActivity } from '../test-utils/seed-honest-activity';
import { drainReplayQueue } from './drain-replay-queue';

async function setupTest() {
  const db = await createTestDB({ isolation: 'schema' });

  await createContentVersion(db.db, createMockContentDocument({ contentVersion: '2' }));

  const keyPair = await resolveTestServiceKeyPair();

  const cache = createReplayCache();

  return {
    db: db.db,
    deps: {
      cache,
      db: db.db,
      keysServiceURL: resolveServiceURL('keys'),
      loadContentDocument: makeContentDocumentLoader(db.db),
      logger: getLogger(['test-replay']),
      privateKey: keyPair.privateKey,
      simVersion: 'test-engine-hash',
    },
    [Symbol.asyncDispose]: async () => {
      cache.stopAll();

      await db[Symbol.asyncDispose]();
    },
  };
}

test('it returns 0 against an idle queue', async () => {
  await using ctx = await setupTest();

  await expect(drainReplayQueue(ctx.deps, 'poke')).resolves.toBe(0);
});

test('it drains a seeded backlog to empty and returns the count', async () => {
  await using ctx = await setupTest();

  const first = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const second = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(1_284_930_112),
  });

  const drained = await drainReplayQueue(ctx.deps, 'poke');

  expect(drained).toBe(2);

  const firstProgress = await readReplayProgress(ctx.db, first.activity.id);
  const secondProgress = await readReplayProgress(ctx.db, second.activity.id);

  expect(firstProgress).toStrictEqual({
    appendedHead: first.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: first.activity.appendedHead,
  });

  expect(secondProgress).toStrictEqual({
    appendedHead: second.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: second.activity.appendedHead,
  });

  await expect(drainReplayQueue(ctx.deps, 'poke')).resolves.toBe(0);
});

test('it settles an append that a writer older than the replay flag left unflagged', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    replayPending: false,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const drained = await drainReplayQueue(ctx.deps, 'poke');

  expect(drained).toBe(1);

  const settled = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(settled).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: fixture.activity.appendedHead,
  });
});

test('it settles a stream split across two drains to its terminal total and chain anchor', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    appendedHead: (total) => Math.max(1, Math.floor(total / 2)),
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const totalCheckpoints = fixture.checkpoints.length;
  const firstBatchCount = fixture.activity.appendedHead;

  expect(firstBatchCount).toBeLessThan(totalCheckpoints);

  const firstDrained = await drainReplayQueue(ctx.deps, 'poke');

  expect(firstDrained).toBe(1);

  await seedAppendedCheckpoints(ctx, {
    activityID: fixture.activity.id,
    avatarID: fixture.activity.avatarId,
    checkpoints: fixture.checkpoints.slice(firstBatchCount),
  });

  const secondDrained = await drainReplayQueue(ctx.deps, 'poke');

  expect(secondDrained).toBe(1);

  const terminal = fixture.engineCheckpoints.at(-1);

  invariant(terminal !== undefined, 'the fixture always ends on a checkpoint');

  const updated = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({
    appendedHead: totalCheckpoints,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: terminal.rewards.xp,
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: totalCheckpoints,
  });

  const terminalCheckpoint = fixture.checkpoints.at(-1);

  invariant(terminalCheckpoint !== undefined, 'the fixture always stores a terminal checkpoint');

  const chain = await readChainAnchors(ctx.db, {
    avatarID: fixture.activity.avatarId,
    scopeID: fixture.activity.scopeId,
    scopeType: fixture.activity.scopeType,
  });

  expect(chain).toStrictEqual({
    appendedChainIndex: expect.any(Number),
    appendedNextSeed: expect.any(String),
    verifiedChainIndex: terminalCheckpoint.payload.chainIndex,
    verifiedNextSeed: terminalCheckpoint.payload.nextSeed,
  });
});

test('it verifies a second drain from a fresh cache, reaching the same terminal total', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    appendedHead: (total) => Math.max(1, Math.floor(total / 2)),
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const totalCheckpoints = fixture.checkpoints.length;
  const firstBatchCount = fixture.activity.appendedHead;

  expect(firstBatchCount).toBeLessThan(totalCheckpoints);

  const firstDrained = await drainReplayQueue(ctx.deps, 'poke');

  expect(firstDrained).toBe(1);

  await seedAppendedCheckpoints(ctx, {
    activityID: fixture.activity.id,
    avatarID: fixture.activity.avatarId,
    checkpoints: fixture.checkpoints.slice(firstBatchCount),
  });

  const coldDeps = { ...ctx.deps, cache: createReplayCache() };

  const secondDrained = await drainReplayQueue(coldDeps, 'poke');

  expect(secondDrained).toBe(1);

  const terminal = fixture.engineCheckpoints.at(-1);

  invariant(terminal !== undefined, 'the fixture always ends on a checkpoint');

  const updated = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({
    appendedHead: totalCheckpoints,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: terminal.rewards.xp,
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: totalCheckpoints,
  });

  const terminalCheckpoint = fixture.checkpoints.at(-1);

  invariant(terminalCheckpoint !== undefined, 'the fixture always stores a terminal checkpoint');

  const chain = await readChainAnchors(ctx.db, {
    avatarID: fixture.activity.avatarId,
    scopeID: fixture.activity.scopeId,
    scopeType: fixture.activity.scopeType,
  });

  expect(chain).toStrictEqual({
    appendedChainIndex: expect.any(Number),
    appendedNextSeed: expect.any(String),
    verifiedChainIndex: terminalCheckpoint.payload.chainIndex,
    verifiedNextSeed: terminalCheckpoint.payload.nextSeed,
  });
});

test('it reuses the same held driver object across two warm drains', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    appendedHead: (total) => Math.max(1, Math.floor((total - 1) / 2)),
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const totalCheckpoints = fixture.checkpoints.length;

  // The stored stream carries only one terminal checkpoint, always its last — splitting one
  // short of the end keeps both batches non-terminal, so the driver stays cached across both.
  const secondBatchCount = totalCheckpoints - 1;
  const firstBatchCount = fixture.activity.appendedHead;

  expect(firstBatchCount).toBeLessThan(secondBatchCount);

  const firstDrained = await drainReplayQueue(ctx.deps, 'poke');

  expect(firstDrained).toBe(1);

  const cachedAfterFirst = ctx.deps.cache.get(fixture.activity.id);

  await seedAppendedCheckpoints(ctx, {
    activityID: fixture.activity.id,
    avatarID: fixture.activity.avatarId,
    checkpoints: fixture.checkpoints.slice(firstBatchCount, secondBatchCount),
  });

  const secondDrained = await drainReplayQueue(ctx.deps, 'poke');

  expect(secondDrained).toBe(1);

  const cachedAfterSecond = ctx.deps.cache.get(fixture.activity.id);

  invariant(cachedAfterFirst !== undefined, 'the first drain caches the driver it built');
  invariant(cachedAfterSecond !== undefined, 'the second drain reuses the cached entry');

  expect(cachedAfterSecond.driver).toBe(cachedAfterFirst.driver);
  expect(cachedAfterSecond.emittedCount).toBe(secondBatchCount);
});

test('it stops draining and reports a database failure carrying a trace id, without hanging', async () => {
  const unreachableDB = createDB({ databaseURL: 'postgresql://bad:bad@127.0.0.1:1/nope' });

  const keyPair = await resolveTestServiceKeyPair();

  const recorded: Array<Readonly<ErrorEvent>> = [];
  const previousHandle = setSentryHandleForTesting(undefined);

  onTestFinished(() => {
    setSentryHandleForTesting(previousHandle);
  });

  onTestFinished(async () => {
    await unreachableDB.destroy();
  });

  await startErrorReporting('https://testpublickey@o0.ingest.sentry.io/1', {
    beforeSend: (event) => {
      recorded.push(event);

      return null;
    },
    disableDefaultIntegrations: true,
  });

  const drained = await drainReplayQueue(
    {
      cache: createReplayCache(),
      db: unreachableDB,
      keysServiceURL: resolveServiceURL('keys'),
      loadContentDocument: makeContentDocumentLoader(unreachableDB),
      logger: getLogger(['test-replay']),
      privateKey: keyPair.privateKey,
      simVersion: 'test-engine-hash',
    },
    'poke',
  );

  expect(drained).toBe(0);

  await waitFor(() => {
    expect(recorded.length).toBeGreaterThan(0);
  });

  expect(recorded[0]?.tags?.['traceID']).toMatch(/^[0-9a-f]{32}$/u);
});
