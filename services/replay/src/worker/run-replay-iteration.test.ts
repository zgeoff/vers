import { expect, onTestFinished, test } from 'bun:test';
import { getLogger, resetSync } from '@logtape/logtape';
import type { ErrorEvent } from '@sentry/bun';
import { createContentVersion, makeContentDocumentLoader } from '@vers/content-registry';
import type { CheckpointPayload } from '@vers/contract-activity';
import { buildCheckpointHash } from '@vers/contract-activity';
import { createMockContentDocument } from '@vers/contract-activity/test-utils';
import type { AvatarItems } from '@vers/db';
import { readActivityStatus, transitionActivityStatus } from '@vers/db';
import { buildStateFromSeed } from '@vers/game-utils';
import { buildLevelFromXP, buildSimulationInput } from '@vers/idle-core';
import { createSimulationDriver } from '@vers/idle-core/replay';
import { resolveServiceURL } from '@vers/mock-services';
import { buildMockScopeSecret, mockKeysService } from '@vers/mock-services/keys';
import { setSentryHandleForTesting, startErrorReporting } from '@vers/service-runtime';
import { createTestDB, resolveTestServiceKeyPair } from '@vers/service-test-utils/bun';
import { withTraceContext } from '@vers/service-utils';
import { seedSimVersion } from '@vers/sim-registry/test-utils';
import { createInMemoryLogs } from '@vers/test-utils/bun';
import { createTraceContext } from '@vers/trace';
import { waitFor } from '@zgeoff/testing';
import type { Selectable } from 'kysely';
import { sql } from 'kysely';
import invariant from 'tiny-invariant';
import { readAvatarItems } from '../apply/read-avatar-items';
import { readAvatarProgress } from '../apply/read-avatar-progress';
import { network } from '../mocks/network';
import { readChainAnchors } from '../queue/read-chain-anchors';
import { readReplayProgress } from '../queue/read-replay-progress';
import { createReplayCache } from '../replay/create-replay-cache';
import { createRemoteReplayProvider } from '../test-utils/create-remote-replay-provider';
import { seedActivity } from '../test-utils/seed-activity';
import { seedAppendedCheckpoints } from '../test-utils/seed-appended-checkpoints';
import { seedAvatar } from '../test-utils/seed-avatar';
import { seedElapsedReplayBackoff } from '../test-utils/seed-elapsed-replay-backoff';
import { seedHonestActivity } from '../test-utils/seed-honest-activity';
import { seedTamperedCheckpoint } from '../test-utils/seed-tampered-checkpoint';
import { runReplayIteration } from './run-replay-iteration';

// the worker's own `db.transaction()` per iteration commits mid-test across several calls, which
// a rolled-back transaction cannot nest, so this suite runs against a committed clone
async function setupTest() {
  const db = await createTestDB({ isolation: 'schema' });

  await createContentVersion(db.db, createMockContentDocument({ contentVersion: '2' }));

  const keyPair = await resolveTestServiceKeyPair();

  return {
    db: db.db,
    privateKey: keyPair.privateKey,
    [Symbol.asyncDispose]: db[Symbol.asyncDispose],
  };
}

test('it replays an honest full stream, matches, and advances the verified head exactly once', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'matched' });

  const updated = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: fixture.activity.appendedHead,
  });

  const idle = await runReplayIteration(deps, cache);

  expect(idle).toStrictEqual({ kind: 'idle' });
});

test('it mints one reward per slot earned by the verified stream', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  await runReplayIteration(deps, cache);

  const expectedSlotCount = fixture.engineCheckpoints.reduce(
    (total, checkpoint) => total + checkpoint.rewardSlots.length,
    0,
  );

  expect(expectedSlotCount).toBeGreaterThan(0);

  const rows = await readAvatarItems(ctx.db, fixture.activity.avatarId);

  expect(rows).toHaveLength(expectedSlotCount);

  const maxChainIndex = fixture.activity.startChainIndex + fixture.activity.appendedHead;

  expect(rows).toSatisfyAll(
    (row: Selectable<AvatarItems>) =>
      row.chainIndex > fixture.activity.startChainIndex && row.chainIndex <= maxChainIndex,
  );
});

test('it verifies a later batch from held state, not a fresh from-Started replay', async () => {
  await using ctx = await setupTest();

  // The stored stream carries only one terminal checkpoint, always its last — splitting one
  // short of the end keeps both batches non-terminal, so the driver stays cached across both.
  // claimed time stays at the whole stream's, so the later batch fits under the duration cap.
  const fixture = await seedHonestActivity(ctx, {
    appendedHead: (total) => Math.max(1, Math.floor((total - 1) / 2)),
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const totalCheckpoints = fixture.checkpoints.length;
  const secondBatchCount = totalCheckpoints - 1;
  const firstBatchCount = fixture.activity.appendedHead;

  expect(firstBatchCount).toBeGreaterThan(0);
  expect(firstBatchCount).toBeLessThan(secondBatchCount);

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const firstOutcome = await runReplayIteration(deps, cache);

  expect(firstOutcome).toStrictEqual({ kind: 'matched' });

  const cachedAfterFirst = cache.get(fixture.activity.id);

  expect(cachedAfterFirst?.emittedCount).toBe(firstBatchCount);

  const remaining = fixture.checkpoints.slice(firstBatchCount, secondBatchCount);

  await seedAppendedCheckpoints(ctx, {
    activityID: fixture.activity.id,
    avatarID: fixture.activity.avatarId,
    checkpoints: remaining,
  });

  const secondOutcome = await runReplayIteration(deps, cache);

  expect(secondOutcome).toStrictEqual({ kind: 'matched' });

  const cachedAfterSecond = cache.get(fixture.activity.id);

  expect(cachedAfterSecond?.driver).toBe(cachedAfterFirst?.driver);
  expect(cachedAfterSecond?.emittedCount).toBe(secondBatchCount);

  const updated = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({
    appendedHead: secondBatchCount,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: secondBatchCount,
  });
});

test('it rejects a checkpoint with a forged continuation seed, rewinds the chain, and voids an active successor', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    activity: { status: 'stopped' },
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const tamperedNextSeed = 'ff'.repeat(16);
  const targetVersion = 2;
  const target = fixture.checkpoints.find((checkpoint) => checkpoint.version === targetVersion);

  invariant(target, 'the fixture always stores a checkpoint at the tampered version');

  const tamperedPayload = { ...target.payload, nextSeed: tamperedNextSeed };

  const tamperedHash = buildCheckpointHash({
    chainIndex: tamperedPayload.chainIndex,
    entropySource: 'server-key',
    nextSeed: tamperedNextSeed,
    prevHash: target.prevHash,
    seed: tamperedPayload.seed,
    time: tamperedPayload.time,
    type: tamperedPayload.type,
    version: targetVersion,
  });

  await seedTamperedCheckpoint(ctx, {
    activityID: fixture.activity.id,
    hash: tamperedHash,
    payload: tamperedPayload,
    version: targetVersion,
  });

  const successor = await seedActivity(ctx, {
    avatarId: fixture.activity.avatarId,
    scopeId: fixture.activity.scopeId,
    scopeType: fixture.activity.scopeType,
    startChainIndex: fixture.checkpoints.length + 10,
    status: 'active',
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'rejected' });

  const updatedActivity = await readActivityStatus(ctx.db, fixture.activity.id);

  const updatedChain = await readChainAnchors(ctx.db, {
    avatarID: fixture.activity.avatarId,
    scopeID: fixture.activity.scopeId,
    scopeType: fixture.activity.scopeType,
  });

  const updatedSuccessor = await readActivityStatus(ctx.db, successor.id);

  expect(updatedActivity).toStrictEqual({ parkedFrom: null, status: 'rejected' });

  expect(updatedChain).toStrictEqual({
    appendedChainIndex: fixture.chain.verifiedChainIndex,
    appendedNextSeed: fixture.chain.verifiedNextSeed,
    verifiedChainIndex: fixture.chain.verifiedChainIndex,
    verifiedNextSeed: fixture.chain.verifiedNextSeed,
  });

  expect(updatedSuccessor).toStrictEqual({ parkedFrom: null, status: 'rejected' });
});

test('it settles no xp and drops the rejected activity from the pending anchor when a checkpoint is forged', async () => {
  await using ctx = await setupTest();

  // a non-zero baseline proves rejection preserves legitimately settled progression rather than
  // passing because there was nothing to lose
  const fixture = await seedHonestActivity(ctx, {
    avatarSettledXP: 500,
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const targetVersion = 1;
  const target = fixture.checkpoints.find((checkpoint) => checkpoint.version === targetVersion);

  invariant(target, 'the fixture always stores a checkpoint at the tampered version');

  const tamperedPayload = { ...target.payload, chainIndex: 999 };

  const tamperedHash = buildCheckpointHash({
    chainIndex: 999,
    entropySource: 'server-key',
    nextSeed: tamperedPayload.nextSeed,
    prevHash: target.prevHash,
    seed: tamperedPayload.seed,
    time: tamperedPayload.time,
    type: tamperedPayload.type,
    version: targetVersion,
  });

  await seedTamperedCheckpoint(ctx, {
    activityID: fixture.activity.id,
    hash: tamperedHash,
    payload: tamperedPayload,
    version: targetVersion,
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'rejected' });

  const updatedActivity = await readActivityStatus(ctx.db, fixture.activity.id);
  const updatedProgress = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updatedActivity).toStrictEqual({ parkedFrom: null, status: 'rejected' });

  expect(updatedProgress).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: 0,
    verifiedAt: null,
    verifiedHead: 0,
  });

  const avatar = await readAvatarProgress(ctx.db, fixture.activity.avatarId);

  expect(avatar).toStrictEqual({ level: buildLevelFromXP(500), xp: 500 });
});

test('it rejects a checkpoint with a forged chain position', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const targetVersion = 1;
  const target = fixture.checkpoints.find((checkpoint) => checkpoint.version === targetVersion);

  invariant(target, 'the fixture always stores a checkpoint at the tampered version');

  const tamperedPayload = { ...target.payload, chainIndex: 999 };

  const tamperedHash = buildCheckpointHash({
    chainIndex: 999,
    entropySource: 'server-key',
    nextSeed: tamperedPayload.nextSeed,
    prevHash: target.prevHash,
    seed: tamperedPayload.seed,
    time: tamperedPayload.time,
    type: tamperedPayload.type,
    version: targetVersion,
  });

  await seedTamperedCheckpoint(ctx, {
    activityID: fixture.activity.id,
    hash: tamperedHash,
    payload: tamperedPayload,
    version: targetVersion,
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'rejected' });
});

test('it rejects a checkpoint claiming the wrong entropy source', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const targetVersion = 1;
  const target = fixture.checkpoints.find((checkpoint) => checkpoint.version === targetVersion);

  invariant(target, 'the fixture always stores a checkpoint at the tampered version');

  const tamperedPayload: CheckpointPayload = { ...target.payload, entropySource: 'device-key' };

  const tamperedHash = buildCheckpointHash({
    chainIndex: tamperedPayload.chainIndex,
    entropySource: 'device-key',
    nextSeed: tamperedPayload.nextSeed,
    prevHash: target.prevHash,
    seed: tamperedPayload.seed,
    time: tamperedPayload.time,
    type: tamperedPayload.type,
    version: targetVersion,
  });

  await seedTamperedCheckpoint(ctx, {
    activityID: fixture.activity.id,
    hash: tamperedHash,
    payload: tamperedPayload,
    version: targetVersion,
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'rejected' });
});

test('it rejects a checkpoint with a forged reward total', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const targetVersion = 1;
  const target = fixture.checkpoints.find((checkpoint) => checkpoint.version === targetVersion);

  invariant(target, 'the fixture always stores a checkpoint at the tampered version');

  await seedTamperedCheckpoint(ctx, {
    activityID: fixture.activity.id,
    payload: { ...target.payload, rewards: { xp: 999_999 } },
    version: targetVersion,
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'rejected' });
});

test('it rejects a wrong continuation seed', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { seed: 'ff'.repeat(16) },
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'rejected' });

  const updatedActivity = await readActivityStatus(ctx.db, fixture.activity.id);

  expect(updatedActivity).toStrictEqual({ parkedFrom: null, status: 'rejected' });
});

test('it parks an activity stamped with an unknown sim version', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { simVersion: 'never-registered-hash' },
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({
    kind: 'parked',
    parked: {
      activityID: fixture.activity.id,
      appendedHead: fixture.activity.appendedHead,
      appendedTimeMs: Number(fixture.activity.appendedTimeMs),
      simVersion: 'never-registered-hash',
      verifiedHead: 0,
    },
    reason: 'unknownVersion',
  });

  const updated = await readActivityStatus(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({ parkedFrom: 'active', status: 'parked' });
});

test('it parks a stopped activity, leaving its chain claimable again', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { simVersion: 'never-registered-hash', status: 'stopped' },
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({
    kind: 'parked',
    parked: {
      activityID: fixture.activity.id,
      appendedHead: fixture.activity.appendedHead,
      appendedTimeMs: Number(fixture.activity.appendedTimeMs),
      simVersion: 'never-registered-hash',
      verifiedHead: 0,
    },
    reason: 'unknownVersion',
  });

  const updated = await readActivityStatus(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({ parkedFrom: 'stopped', status: 'parked' });

  const next = await runReplayIteration(deps, cache);

  expect(next).toStrictEqual({ kind: 'idle' });
});

test('it parks an activity stamped with a retention-expired sim version', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { simVersion: 'pruned-hash' },
  });

  await seedSimVersion(ctx, { engineHash: 'pruned-hash', status: 'pruned' });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({
    kind: 'parked',
    parked: {
      activityID: fixture.activity.id,
      appendedHead: fixture.activity.appendedHead,
      appendedTimeMs: Number(fixture.activity.appendedTimeMs),
      simVersion: 'pruned-hash',
      verifiedHead: 0,
    },
    reason: 'expired',
  });
});

test('it parks rather than rejects when the duration cap trips before the expected checkpoint count', async () => {
  await using ctx = await setupTest();

  // A claimed time far below what the stored stream actually took sizes a duration cap the
  // engine can't reach even on a fresh, honest replay — an operational bound trip, not evidence
  // the stream itself is dishonest.
  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { appendedTimeMs: 100 },
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({
    kind: 'parked',
    parked: {
      activityID: fixture.activity.id,
      appendedHead: fixture.activity.appendedHead,
      appendedTimeMs: 100,
      simVersion: fixture.activity.simVersion,
      verifiedHead: 0,
    },
    reason: 'durationCapExceeded',
  });

  const updated = await readActivityStatus(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({ parkedFrom: 'active', status: 'parked' });
});

test('it writes the park line once the park commits', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { simVersion: 'never-registered-hash' },
  });

  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  onTestFinished(() => {
    resetSync();
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  await runReplayIteration(deps, cache);

  expect(logs.records).toHaveLength(1);

  expect(logs.records[0]).toMatchObject({
    level: 'warning',
    properties: {
      activityID: fixture.activity.id,
      checkpointCount: fixture.activity.appendedHead,
      reason: 'unknownVersion',
      simVersion: 'never-registered-hash',
    },
    rawMessage: 'sim version unrecognized; parking activity',
  });
});

test('it writes no park line when the park rolls back', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { simVersion: 'never-registered-hash' },
  });

  await sql`
    create function refuse_park() returns trigger language plpgsql as $$
    begin
      raise exception 'park refused';
    end
    $$
  `.execute(ctx.db);

  await sql`
    create constraint trigger refuse_park after update on activities
    deferrable initially deferred
    for each row when (new.status = 'parked') execute function refuse_park()
  `.execute(ctx.db);

  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  onTestFinished(() => {
    resetSync();
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'backedOff', reason: 'errored' });

  expect(logs.records.map((record) => record.rawMessage)).toStrictEqual([
    'replay iteration failed; backing the activity off',
  ]);

  const updated = await readActivityStatus(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({ parkedFrom: null, status: 'active' });
});

test('it writes the quarantine line once the quarantine commits', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { replayAttempts: 4 },
    verifiedHead: (total) => Math.floor(total / 2),
  });

  const firstBatchCount = Math.floor(fixture.checkpoints.length / 2);
  const cache = createReplayCache();

  const corruptInput = buildSimulationInput(
    createMockContentDocument({ contentVersion: '2' }).encounter,
    {
      avatarID: fixture.activity.avatarId,
      buildSnapshot: { level: 1, xp: 0 },
      contentVersion: fixture.activity.contentVersion,
      encounterNode: { difficulty: 1 },
      id: fixture.activity.id,
      seed: 'ff'.repeat(16),
    },
  );

  const corruptDriver = createSimulationDriver(corruptInput.activity, corruptInput.avatar);
  const resumePoint = fixture.checkpoints[firstBatchCount - 1];

  invariant(resumePoint, 'the fixture always stores a checkpoint at the cached head');

  await corruptDriver.advanceToDuration(resumePoint.payload.time);

  cache.set(fixture.activity.id, {
    driver: corruptDriver,
    emittedCount: firstBatchCount,
    lastHash: resumePoint.hash,
  });

  const logs = createInMemoryLogs({ lowestLevel: 'error' });

  onTestFinished(() => {
    resetSync();
  });

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ activityID: fixture.activity.id, kind: 'quarantined' });
  expect(logs.records).toHaveLength(1);

  expect(logs.records[0]).toMatchObject({
    level: 'error',
    properties: { activityID: fixture.activity.id },
    rawMessage: 'replay attempts exhausted; activity quarantined',
  });
});

test('it writes no quarantine line when the quarantine rolls back', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { replayAttempts: 4 },
    verifiedHead: (total) => Math.floor(total / 2),
  });

  const firstBatchCount = Math.floor(fixture.checkpoints.length / 2);

  await sql`
    create function refuse_quarantine() returns trigger language plpgsql as $$
    begin
      raise exception 'quarantine refused';
    end
    $$
  `.execute(ctx.db);

  await sql`
    create constraint trigger refuse_quarantine after update on activities
    deferrable initially deferred
    for each row when (new.status = 'quarantined') execute function refuse_quarantine()
  `.execute(ctx.db);

  const cache = createReplayCache();

  const corruptInput = buildSimulationInput(
    createMockContentDocument({ contentVersion: '2' }).encounter,
    {
      avatarID: fixture.activity.avatarId,
      buildSnapshot: { level: 1, xp: 0 },
      contentVersion: fixture.activity.contentVersion,
      encounterNode: { difficulty: 1 },
      id: fixture.activity.id,
      seed: 'ff'.repeat(16),
    },
  );

  const corruptDriver = createSimulationDriver(corruptInput.activity, corruptInput.avatar);
  const resumePoint = fixture.checkpoints[firstBatchCount - 1];

  invariant(resumePoint, 'the fixture always stores a checkpoint at the cached head');

  await corruptDriver.advanceToDuration(resumePoint.payload.time);

  cache.set(fixture.activity.id, {
    driver: corruptDriver,
    emittedCount: firstBatchCount,
    lastHash: resumePoint.hash,
  });

  const logs = createInMemoryLogs({ lowestLevel: 'error' });

  onTestFinished(() => {
    resetSync();
  });

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'backedOff', reason: 'errored' });

  expect(logs.records.map((record) => record.rawMessage)).toStrictEqual([
    'replay iteration failed; backing the activity off',
  ]);

  const updated = await readActivityStatus(ctx.db, fixture.activity.id);
  const progress = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({ parkedFrom: null, status: 'active' });

  expect(progress).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 4,
    replayBackoffs: 1,
    replayBackoffUntil: expect.toBeValidDate(),
    settledXP: 0,
    verifiedAt: null,
    verifiedHead: firstBatchCount,
  });
});

test('it backs off an activity without counting an attempt or parking it when the provider is unavailable', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { simVersion: 'unreachable-provider-hash' },
  });

  await seedSimVersion(ctx, {
    engineHash: 'unreachable-provider-hash',
    providerUrl: 'http://127.0.0.1:1',
    retainedUntil: new Date(Date.now() + 86_400_000),
    status: 'active',
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'backedOff', reason: 'provider-unavailable' });

  const updated = await readActivityStatus(ctx.db, fixture.activity.id);
  const progress = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({ parkedFrom: null, status: 'active' });

  expect(progress).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 1,
    replayBackoffUntil: expect.toBeAfter(new Date()),
    settledXP: 0,
    verifiedAt: null,
    verifiedHead: 0,
  });

  await expect(runReplayIteration(deps, cache)).resolves.toStrictEqual({ kind: 'idle' });
});

test('it backs off an activity when the keys service is unreachable on its first pass, and verifies it once the keys service recovers', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  let keysReachable = false;

  network.use(
    mockKeysService.deriveScopeSecret.handler((args) => {
      if (!keysReachable) {
        throw new Error('keys backend unreachable');
      }

      const secret = buildMockScopeSecret(
        args.input.avatarID,
        args.input.secretRef,
        args.input.secretVersion,
      );

      return { secret: Buffer.from(secret).toString('hex') };
    }),
  );

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'backedOff', reason: 'keys-unavailable' });

  const backedOffStatus = await readActivityStatus(ctx.db, fixture.activity.id);
  const backedOff = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(backedOffStatus).toStrictEqual({ parkedFrom: null, status: 'active' });

  expect(backedOff).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 1,
    replayBackoffUntil: expect.toBeValidDate(),
    settledXP: 0,
    verifiedAt: null,
    verifiedHead: 0,
  });

  keysReachable = true;

  await seedElapsedReplayBackoff(ctx, { activityID: fixture.activity.id });

  const recovered = await runReplayIteration(deps, cache);

  expect(recovered).toStrictEqual({ kind: 'matched' });

  const verified = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(verified).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: fixture.activity.appendedHead,
  });
});

test('it backs off an activity and settles nothing when the keys service fails during the reward mint', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  network.use(
    mockKeysService.deriveAvatarKey.handler(() => {
      throw new Error('keys backend unreachable');
    }),
  );

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'backedOff', reason: 'keys-unavailable' });

  const updated = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 1,
    replayBackoffUntil: expect.toBeValidDate(),
    settledXP: 0,
    verifiedAt: null,
    verifiedHead: 0,
  });

  const items = await readAvatarItems(ctx.db, fixture.activity.avatarId);

  expect(items).toBeEmpty();
});

test('it backs off an activity when the iteration deadline fires while a dependency hangs', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  network.use(mockKeysService.deriveScopeSecret.handler(() => new Promise<never>(() => {})));

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    iterationDeadlineMs: 200,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'backedOff', reason: 'deadline' });

  const updated = await readActivityStatus(ctx.db, fixture.activity.id);
  const progress = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({ parkedFrom: null, status: 'active' });

  expect(progress).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 1,
    replayBackoffUntil: expect.toBeValidDate(),
    settledXP: 0,
    verifiedAt: null,
    verifiedHead: 0,
  });
});

test('it evicts and rebuilds from Started when the cached driver no longer matches the loaded segment', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    verifiedHead: (total) => total - 1,
  });

  const totalCheckpoints = fixture.checkpoints.length;
  const firstBatchCount = totalCheckpoints - 1;
  const cache = createReplayCache();
  const staleContent = createMockContentDocument({ contentVersion: '2' }).encounter;

  const staleInput = buildSimulationInput(staleContent, {
    avatarID: fixture.activity.avatarId,
    buildSnapshot: { level: 1, xp: 0 },
    contentVersion: fixture.activity.contentVersion,
    encounterNode: { difficulty: 1 },
    id: fixture.activity.id,
    seed: fixture.activity.seed,
  });

  // A cache entry keyed to this activity but stamped with coordinates from a different point in
  // the stream — the state a stale or mismatched resume would leave behind.
  cache.set(fixture.activity.id, {
    driver: createSimulationDriver(staleInput.activity, staleInput.avatar),
    emittedCount: firstBatchCount,
    lastHash: 'stale-hash-not-the-real-predecessor',
  });

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'matched' });

  const updated = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({
    appendedHead: totalCheckpoints,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: totalCheckpoints,
  });
});

test('it backs off an unexpected replay error without counting an attempt', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { simVersion: 'stamped-hash-the-provider-disowns' },
  });

  const remote = await createRemoteReplayProvider('providers-actual-hash');

  await seedSimVersion(ctx, {
    engineHash: 'stamped-hash-the-provider-disowns',
    providerUrl: remote.url,
    retainedUntil: new Date(Date.now() + 86_400_000),
    status: 'active',
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'backedOff', reason: 'errored' });

  const updated = await readActivityStatus(ctx.db, fixture.activity.id);
  const progress = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({ parkedFrom: null, status: 'active' });

  expect(progress).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 1,
    replayBackoffUntil: expect.toBeValidDate(),
    settledXP: 0,
    verifiedAt: null,
    verifiedHead: 0,
  });
});

test('it reports an iteration failure exactly once when a target was claimed', async () => {
  await using ctx = await setupTest();

  await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    stamped: { simVersion: 'stamped-hash-the-provider-disowns' },
  });

  const remote = await createRemoteReplayProvider('providers-actual-hash');

  await seedSimVersion(ctx, {
    engineHash: 'stamped-hash-the-provider-disowns',
    providerUrl: remote.url,
    retainedUntil: new Date(Date.now() + 86_400_000),
    status: 'active',
  });

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const recorded: Array<Readonly<ErrorEvent>> = [];
  const previousHandle = setSentryHandleForTesting(undefined);

  onTestFinished(() => {
    setSentryHandleForTesting(previousHandle);
  });

  await startErrorReporting('https://testpublickey@o0.ingest.sentry.io/1', {
    beforeSend: (event) => {
      recorded.push(event);

      return null;
    },
    disableDefaultIntegrations: true,
  });

  const trace = createTraceContext();

  const outcome = await withTraceContext(trace, () => runReplayIteration(deps, cache));

  expect(outcome).toStrictEqual({ kind: 'backedOff', reason: 'errored' });

  await waitFor(() => {
    expect(recorded).toHaveLength(1);
  });

  expect(recorded[0]?.tags).toMatchObject({ traceID: trace.traceID });
});

test('it does not reject a divergence that fails to reproduce on the fresh confirm replay', async () => {
  await using ctx = await setupTest();

  const fixture = await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
    verifiedHead: (total) => Math.floor(total / 2),
  });

  const totalCheckpoints = fixture.checkpoints.length;
  const firstBatchCount = Math.floor(totalCheckpoints / 2);

  expect(firstBatchCount).toBeGreaterThan(0);
  expect(firstBatchCount).toBeLessThan(totalCheckpoints);

  const cache = createReplayCache();

  const corruptInput = buildSimulationInput(
    createMockContentDocument({ contentVersion: '2' }).encounter,
    {
      avatarID: fixture.activity.avatarId,
      buildSnapshot: { level: 1, xp: 0 },
      contentVersion: fixture.activity.contentVersion,
      encounterNode: { difficulty: 1 },
      id: fixture.activity.id,
      seed: 'ff'.repeat(16),
    },
  );

  const corruptDriver = createSimulationDriver(corruptInput.activity, corruptInput.avatar);
  const resumePoint = fixture.checkpoints[firstBatchCount - 1];

  invariant(resumePoint, 'the fixture always stores a checkpoint at the cached head');

  await corruptDriver.advanceToDuration(resumePoint.payload.time);

  cache.set(fixture.activity.id, {
    driver: corruptDriver,
    emittedCount: firstBatchCount,
    lastHash: resumePoint.hash,
  });

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const outcome = await runReplayIteration(deps, cache);

  expect(outcome).toStrictEqual({ kind: 'unconfirmedDivergence' });

  const updated = await readActivityStatus(ctx.db, fixture.activity.id);
  const progress = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({ parkedFrom: null, status: 'active' });

  expect(progress).toStrictEqual({
    appendedHead: fixture.activity.appendedHead,
    replayAttempts: 1,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: 0,
    verifiedAt: null,
    verifiedHead: firstBatchCount,
  });

  expect(cache.get(fixture.activity.id)).toBeUndefined();
});

test("it advances the chain verified anchor from a user-stopped activity's tail, and an honest successor verifies", async () => {
  await using ctx = await setupTest();

  const predecessor = await seedHonestActivity(ctx, {
    activity: { status: 'stopped' },
    appendedHead: (total) => total - 1,
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const tailCount = predecessor.checkpoints.length - 1;
  const tail = predecessor.checkpoints[tailCount - 1];

  invariant(tail, 'the fixture always stores a checkpoint at the trimmed tail');

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const predecessorOutcome = await runReplayIteration(deps, cache);

  expect(predecessorOutcome).toStrictEqual({ kind: 'matched' });

  const expectedAnchor = {
    verifiedChainIndex: tail.payload.chainIndex,
    verifiedNextSeed: tail.payload.nextSeed,
  };

  const chainAfterPredecessor = await readChainAnchors(ctx.db, {
    avatarID: predecessor.activity.avatarId,
    scopeID: predecessor.activity.scopeId,
    scopeType: predecessor.activity.scopeType,
  });

  expect(chainAfterPredecessor).toStrictEqual({
    appendedChainIndex: expect.any(Number),
    appendedNextSeed: expect.any(String),
    ...expectedAnchor,
  });

  const successor = await seedHonestActivity(ctx, {
    duration: 80_000,
    chainRow: predecessor.chain,
    seed: expectedAnchor.verifiedNextSeed,
    startChainIndex: expectedAnchor.verifiedChainIndex,
  });

  const successorOutcome = await runReplayIteration(deps, cache);

  expect(successorOutcome).toStrictEqual({ kind: 'matched' });

  const successorRow = await readReplayProgress(ctx.db, successor.activity.id);

  expect(successorRow).toStrictEqual({
    appendedHead: successor.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: successor.activity.appendedHead,
  });
});

test("it advances the chain verified anchor from a capped activity's tail, and an honest successor verifies", async () => {
  await using ctx = await setupTest();

  const predecessor = await seedHonestActivity(ctx, {
    activity: { status: 'capped' },
    appendedHead: (total) => total - 1,
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const tailCount = predecessor.checkpoints.length - 1;
  const tail = predecessor.checkpoints[tailCount - 1];

  invariant(tail, 'the fixture always stores a checkpoint at the trimmed tail');

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const predecessorOutcome = await runReplayIteration(deps, cache);

  expect(predecessorOutcome).toStrictEqual({ kind: 'matched' });

  const expectedAnchor = {
    verifiedChainIndex: tail.payload.chainIndex,
    verifiedNextSeed: tail.payload.nextSeed,
  };

  const chainAfterPredecessor = await readChainAnchors(ctx.db, {
    avatarID: predecessor.activity.avatarId,
    scopeID: predecessor.activity.scopeId,
    scopeType: predecessor.activity.scopeType,
  });

  expect(chainAfterPredecessor).toStrictEqual({
    appendedChainIndex: expect.any(Number),
    appendedNextSeed: expect.any(String),
    ...expectedAnchor,
  });

  const successor = await seedHonestActivity(ctx, {
    duration: 80_000,
    chainRow: predecessor.chain,
    seed: expectedAnchor.verifiedNextSeed,
    startChainIndex: expectedAnchor.verifiedChainIndex,
  });

  const successorOutcome = await runReplayIteration(deps, cache);

  expect(successorOutcome).toStrictEqual({ kind: 'matched' });

  const successorRow = await readReplayProgress(ctx.db, successor.activity.id);

  expect(successorRow).toStrictEqual({
    appendedHead: successor.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: successor.activity.appendedHead,
  });
});

test('it reconciles the anchor once a successor claims a forward-exited predecessor position for a stream fully verified while still active', async () => {
  await using ctx = await setupTest();

  // A pinned avatar id keeps the sealed content derivation — and with it both fixtures' checkpoint
  // timelines — identical across runs; a random id would re-derive a different pool each run.
  const avatar = await seedAvatar(ctx, { id: 'avatar_reconcile' });

  const predecessor = await seedHonestActivity(ctx, {
    appendedHead: (total) => total - 1,
    avatarID: avatar.id,
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const tailCount = predecessor.checkpoints.length - 1;
  const tail = predecessor.checkpoints[tailCount - 1];

  invariant(tail, 'the fixture always stores a checkpoint at the trimmed tail');

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const verifyOutcome = await runReplayIteration(deps, cache);

  expect(verifyOutcome).toStrictEqual({ kind: 'matched' });

  const chainWhileActive = await readChainAnchors(ctx.db, {
    avatarID: predecessor.activity.avatarId,
    scopeID: predecessor.activity.scopeId,
    scopeType: predecessor.activity.scopeType,
  });

  expect(chainWhileActive).toStrictEqual({
    appendedChainIndex: expect.any(Number),
    appendedNextSeed: expect.any(String),
    verifiedChainIndex: predecessor.chain.verifiedChainIndex,
    verifiedNextSeed: predecessor.chain.verifiedNextSeed,
  });

  const idleOutcome = await runReplayIteration(deps, cache);

  expect(idleOutcome).toStrictEqual({ kind: 'idle' });

  await transitionActivityStatus(ctx.db, predecessor.activity.id, {
    from: ['active'],
    to: 'stopped',
  }).execute();

  const expectedAnchor = {
    verifiedChainIndex: tail.payload.chainIndex,
    verifiedNextSeed: tail.payload.nextSeed,
  };

  // This reconciled seed's authored encounter resolves to a terminal checkpoint at 66,250ms of
  // simulated time; a 60s duration keeps the successor mid-run so its own match never advances
  // the chain, leaving the reconciliation above as the only write to assert against.
  const successor = await seedHonestActivity(ctx, {
    duration: 60_000,
    chainRow: predecessor.chain,
    seed: expectedAnchor.verifiedNextSeed,
    startChainIndex: expectedAnchor.verifiedChainIndex,
  });

  const successorOutcome = await runReplayIteration(deps, cache);

  expect(successorOutcome).toStrictEqual({ kind: 'matched' });

  const chainAfterReconcile = await readChainAnchors(ctx.db, {
    avatarID: predecessor.activity.avatarId,
    scopeID: predecessor.activity.scopeId,
    scopeType: predecessor.activity.scopeType,
  });

  expect(chainAfterReconcile).toStrictEqual({
    appendedChainIndex: expect.any(Number),
    appendedNextSeed: expect.any(String),
    ...expectedAnchor,
  });

  const successorRow = await readReplayProgress(ctx.db, successor.activity.id);

  expect(successorRow).toStrictEqual({
    appendedHead: successor.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: successor.activity.appendedHead,
  });
});

test('it leaves the anchor untouched for a stopped activity whose only checkpoint is Started, and an honest successor verifies from it', async () => {
  await using ctx = await setupTest();

  const predecessor = await seedHonestActivity(ctx, {
    activity: { status: 'stopped' },
    duration: 1,
    seed: buildStateFromSeed(3_047_525_658),
  });

  expect(predecessor.checkpoints).toHaveLength(1);
  expect(predecessor.checkpoints[0]?.payload.type).toBe('started');

  const cache = createReplayCache();

  const deps = {
    cache,
    db: ctx.db,
    keysServiceURL: resolveServiceURL('keys'),
    loadContentDocument: makeContentDocumentLoader(ctx.db),
    logger: getLogger(['test-replay']),
    privateKey: ctx.privateKey,
    simVersion: 'test-engine-hash',
  };

  const predecessorOutcome = await runReplayIteration(deps, cache);

  expect(predecessorOutcome).toStrictEqual({ kind: 'matched' });

  const chainAfterPredecessor = await readChainAnchors(ctx.db, {
    avatarID: predecessor.activity.avatarId,
    scopeID: predecessor.activity.scopeId,
    scopeType: predecessor.activity.scopeType,
  });

  expect(chainAfterPredecessor).toStrictEqual({
    appendedChainIndex: expect.any(Number),
    appendedNextSeed: expect.any(String),
    verifiedChainIndex: predecessor.chain.verifiedChainIndex,
    verifiedNextSeed: predecessor.chain.verifiedNextSeed,
  });

  const successor = await seedHonestActivity(ctx, {
    duration: 80_000,
    chainRow: predecessor.chain,
    seed: predecessor.chain.verifiedNextSeed,
    startChainIndex: predecessor.chain.verifiedChainIndex,
  });

  const successorOutcome = await runReplayIteration(deps, cache);

  expect(successorOutcome).toStrictEqual({ kind: 'matched' });

  const successorRow = await readReplayProgress(ctx.db, successor.activity.id);

  expect(successorRow).toStrictEqual({
    appendedHead: successor.activity.appendedHead,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: successor.activity.appendedHead,
  });
});
