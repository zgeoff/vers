import { expect, onTestFinished, test } from 'bun:test';
import { ActivityFailureAction, buildXPThreshold } from '@vers/idle-core';
import {
  createActivityRow,
  createTestDB,
  seedActivityCheckpoint,
} from '@vers/service-test-utils/bun';
import invariant from 'tiny-invariant';
import { readReconciliation } from './read-reconciliation';
import { writePlayerAccounts } from './write-player-accounts';

async function setupTest() {
  const testDB = await createTestDB({ isolation: 'schema' });

  onTestFinished(() => testDB[Symbol.asyncDispose]());

  return { db: testDB.db };
}

test('it counts the unproved checkpoints and the held activities', async () => {
  const ctx = await setupTest();

  const accounts = await writePlayerAccounts(
    ctx.db,
    [
      {
        failureAction: ActivityFailureAction.Retry,
        index: 0,
        level: 1,
        simVersion: 'engine-a',
        userID: 'user_1',
      },
    ],
    'run1',
  );

  const [account] = accounts;

  invariant(account !== undefined);

  await createActivityRow(ctx.db, {
    appendedHead: 4,
    appendedTimeMs: 40_000,
    avatarId: account.avatarID,
    verifiedHead: 1,
  });

  await createActivityRow(ctx.db, {
    appendedHead: 2,
    appendedTimeMs: 20_000,
    avatarId: account.avatarID,
    status: 'parked',
    verifiedHead: 2,
  });

  const reconciliation = await readReconciliation(ctx.db, accounts, new Map());

  expect(reconciliation).toMatchObject({
    activities: 2,
    checkpoints: 6,
    held: 1,
    simulatedMs: 60_000,
    unverified: 3,
  });
});

test('it counts each avatar whose XP differs from its seeded XP plus what it settled', async () => {
  const ctx = await setupTest();

  const accounts = await writePlayerAccounts(
    ctx.db,
    [
      {
        failureAction: ActivityFailureAction.Retry,
        index: 0,
        level: 3,
        simVersion: 'engine-a',
        userID: 'user_1',
      },
      {
        failureAction: ActivityFailureAction.Retry,
        index: 1,
        level: 3,
        simVersion: 'engine-a',
        userID: 'user_2',
      },
    ],
    'run2',
  );

  const [paid, unpaid] = accounts;

  invariant(paid !== undefined && unpaid !== undefined);

  await createActivityRow(ctx.db, { avatarId: paid.avatarID, settledXp: 50 });
  await createActivityRow(ctx.db, { avatarId: unpaid.avatarID, settledXp: 50 });

  await ctx.db
    .updateTable('avatars')
    .set({ xp: buildXPThreshold(3) + 50 })
    .where('id', '=', paid.avatarID)
    .execute();

  const reconciliation = await readReconciliation(ctx.db, accounts, new Map());

  expect(reconciliation.avatarXPMismatches).toBe(1);
});

test('it counts each delivered run that settled at other XP than its stream earned', async () => {
  const ctx = await setupTest();

  const accounts = await writePlayerAccounts(
    ctx.db,
    [
      {
        failureAction: ActivityFailureAction.Retry,
        index: 0,
        level: 1,
        simVersion: 'engine-a',
        userID: 'user_1',
      },
    ],
    'run3',
  );

  const [account] = accounts;

  invariant(account !== undefined);

  const matched = await createActivityRow(ctx.db, {
    avatarId: account.avatarID,
    settledXp: 30,
    status: 'stopped',
  });

  const short = await createActivityRow(ctx.db, {
    avatarId: account.avatarID,
    settledXp: 10,
    status: 'stopped',
  });

  const reconciliation = await readReconciliation(
    ctx.db,
    accounts,
    new Map([
      [matched.id, 30],
      [short.id, 25],
    ]),
  );

  expect(reconciliation.runXPMismatches).toBe(1);
});

test('it counts a planned run that never reached the database as a mismatch', async () => {
  const ctx = await setupTest();

  const accounts = await writePlayerAccounts(
    ctx.db,
    [
      {
        failureAction: ActivityFailureAction.Retry,
        index: 0,
        level: 1,
        simVersion: 'engine-a',
        userID: 'user_1',
      },
    ],
    'run5',
  );

  const [account] = accounts;

  invariant(account !== undefined);

  const delivered = await createActivityRow(ctx.db, {
    avatarId: account.avatarID,
    settledXp: 30,
    status: 'stopped',
  });

  const reconciliation = await readReconciliation(
    ctx.db,
    accounts,
    new Map([
      [delivered.id, 30],
      ['act_never_delivered', 25],
    ]),
  );

  expect(reconciliation.runXPMismatches).toBe(1);
});

test('it counts the terminal checkpoints by how each attempt ended', async () => {
  const ctx = await setupTest();

  const accounts = await writePlayerAccounts(
    ctx.db,
    [
      {
        failureAction: ActivityFailureAction.Retry,
        index: 0,
        level: 1,
        simVersion: 'engine-a',
        userID: 'user_1',
      },
    ],
    'run4',
  );

  const [account] = accounts;

  invariant(account !== undefined);

  const won = await createActivityRow(ctx.db, {
    appendedHead: 2,
    avatarId: account.avatarID,
    status: 'stopped',
  });

  const lost = await createActivityRow(ctx.db, {
    appendedHead: 1,
    avatarId: account.avatarID,
    status: 'stopped',
  });

  await seedActivityCheckpoint(ctx, {
    activityId: won.id,
    hash: 'h1',
    payload: { type: 'progress' },
    prevHash: 'h0',
    version: 1,
  });

  await seedActivityCheckpoint(ctx, {
    activityId: won.id,
    hash: 'h2',
    payload: { type: 'completed' },
    prevHash: 'h1',
    version: 2,
  });

  await seedActivityCheckpoint(ctx, {
    activityId: lost.id,
    hash: 'h3',
    payload: { type: 'failed' },
    prevHash: 'h0',
    version: 1,
  });

  const reconciliation = await readReconciliation(ctx.db, accounts, new Map());

  expect(reconciliation.outcomes).toStrictEqual({ completed: 1, failed: 1 });
});
