import { expect, test } from 'bun:test';
import { createContentVersion } from '@vers/content-registry';
import type { QAAccount } from '@vers/contract-activity';
import { CheckpointPayloadSchema } from '@vers/contract-activity';
import { createMockContentDocument } from '@vers/contract-activity/test-utils';
import type { Activities } from '@vers/db';
import { buildLevelFromXP } from '@vers/idle-core';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedSimVersion } from '@vers/sim-registry/test-utils';
import type { Selectable } from 'kysely';
import invariant from 'tiny-invariant';
import { applyQASeed } from './apply-qa-seed';

// the seed commits in its own interactive transaction, which the default transaction-isolation
// handle can't nest
async function setupTest() {
  const db = await createTestDB({ isolation: 'schema' });

  const deps = {
    db: db.db,
    readAvatarKeys: () =>
      Promise.resolve({
        rollKey: new Uint8Array(32).fill(3),
        scopeSecret: new Uint8Array(32).fill(4),
      }),
  };

  return { db: db.db, deps, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it gives a user this database never held an active avatar at level 1 with no runs', async () => {
  await using ctx = await setupTest();

  const seeded = await applyQASeed(ctx.deps, {
    avatarName: 'qaaah',
    entropy: { genesisSeed: '0123456789abcdef0123456789abcdef', userSeed: 7 },
    keyVersion: 1,
    level: 1,
    now: new Date(),
    runs: 0,
    secretRef: 'worldmap',
    secretVersion: 1,
    userID: 'user_1',
  });

  invariant(seeded.kind === 'created', 'a free name always gets an avatar');

  const avatar = await ctx.db
    .selectFrom('avatars')
    .selectAll()
    .where('userId', '=', 'user_1')
    .executeTakeFirstOrThrow();

  expect(avatar).toMatchObject({
    id: seeded.account.avatar.id,
    isQa: true,
    level: 1,
    name: 'qaaah',
    xp: 0,
  });

  await expect(
    ctx.db
      .selectFrom('activeAvatars')
      .select('avatarId')
      .where('userId', '=', 'user_1')
      .executeTakeFirst(),
  ).resolves.toStrictEqual({ avatarId: avatar.id });

  expect(seeded.account.runs).toBeEmpty();

  await expect(
    ctx.db
      .selectFrom('activityChains')
      .select('scopeId')
      .where('avatarId', '=', avatar.id)
      .executeTakeFirst(),
  ).resolves.toBeUndefined();
});

test("it seeds verified origin runs whose chain anchors sit on the last run's tail", async () => {
  await using ctx = await setupTest();

  await seedSimVersion(ctx, { status: 'active' });
  await createContentVersion(ctx.db, createMockContentDocument({ contentVersion: '2' }));

  const seeded = await applyQASeed(ctx.deps, {
    avatarName: 'qaruns',
    entropy: { genesisSeed: '0123456789abcdef0123456789abcdef', userSeed: 7 },
    keyVersion: 1,
    level: 6,
    now: new Date(),
    runs: 2,
    secretRef: 'worldmap',
    secretVersion: 1,
    userID: 'user_1',
  });

  invariant(seeded.kind === 'created', 'a free name always gets an avatar');

  const activities = await ctx.db
    .selectFrom('activities')
    .selectAll()
    .where('avatarId', '=', seeded.account.avatar.id)
    .orderBy('startedAt')
    .execute();

  expect(activities).toHaveLength(2);

  expect(activities).toSatisfyAll(
    (row: Readonly<Selectable<Activities>>) =>
      row.status === 'stopped' &&
      row.verifiedHead === row.appendedHead &&
      row.appendedHead > 1 &&
      row.keyVersion === 1 &&
      row.secretRef === 'worldmap' &&
      row.secretVersion === 1,
  );

  const [first, second] = activities;

  invariant(first !== undefined && second !== undefined, 'two runs were seeded');

  expect(second.predecessorActivityId).toBe(first.id);

  const tail = await ctx.db
    .selectFrom('activityCheckpoints')
    .selectAll()
    .where('activityId', '=', second.id)
    .where('version', '=', second.appendedHead)
    .executeTakeFirstOrThrow();

  const payload = CheckpointPayloadSchema.parse(tail.payload);

  await expect(
    ctx.db
      .selectFrom('activityChains')
      .select(['appendedChainIndex', 'appendedNextSeed', 'verifiedChainIndex', 'verifiedNextSeed'])
      .where('avatarId', '=', seeded.account.avatar.id)
      .executeTakeFirst(),
  ).resolves.toStrictEqual({
    appendedChainIndex: payload.chainIndex,
    appendedNextSeed: payload.nextSeed,
    verifiedChainIndex: payload.chainIndex,
    verifiedNextSeed: payload.nextSeed,
  });

  const avatar = await ctx.db
    .selectFrom('avatars')
    .select(['level', 'xp'])
    .where('id', '=', seeded.account.avatar.id)
    .executeTakeFirstOrThrow();

  expect(avatar.xp).toBe(2500 + seeded.account.runs.reduce((sum, run) => sum + run.xpDelta, 0));
  expect(avatar.level).toBe(buildLevelFromXP(avatar.xp));

  expect(seeded.account.runs).toSatisfyAll(
    (run: QAAccount['runs'][number]) => run.outcome === 'completed',
  );

  await expect(
    ctx.db
      .selectFrom('avatarGrants')
      .select(['key', 'kind'])
      .where('avatarId', '=', seeded.account.avatar.id)
      .execute(),
  ).resolves.toStrictEqual([{ key: '0_0', kind: 'first_clear' }]);
});

test('it reads the keys of the avatar it seeds runs for', async () => {
  await using ctx = await setupTest();

  await seedSimVersion(ctx, { status: 'active' });
  await createContentVersion(ctx.db, createMockContentDocument({ contentVersion: '2' }));

  const readAvatarIDs: Array<string> = [];

  const seeded = await applyQASeed(
    {
      db: ctx.db,
      readAvatarKeys: (avatarID) => {
        readAvatarIDs.push(avatarID);

        return ctx.deps.readAvatarKeys();
      },
    },
    {
      avatarName: 'qakeys',
      entropy: { genesisSeed: '0123456789abcdef0123456789abcdef', userSeed: 7 },
      keyVersion: 1,
      level: 2,
      now: new Date(),
      runs: 1,
      secretRef: 'worldmap',
      secretVersion: 1,
      userID: 'user_1',
    },
  );

  invariant(seeded.kind === 'created', 'a free name always gets an avatar');

  expect(readAvatarIDs).toStrictEqual([seeded.account.avatar.id]);
});

test('it reports an avatar name another account holds and writes no avatar', async () => {
  await using ctx = await setupTest();

  await applyQASeed(ctx.deps, {
    avatarName: 'qadup',
    entropy: { genesisSeed: '0123456789abcdef0123456789abcdef', userSeed: 7 },
    keyVersion: 1,
    level: 1,
    now: new Date(),
    runs: 0,
    secretRef: 'worldmap',
    secretVersion: 1,
    userID: 'user_1',
  });

  const second = await applyQASeed(ctx.deps, {
    avatarName: 'qadup',
    entropy: { genesisSeed: '0123456789abcdef0123456789abcdef', userSeed: 7 },
    keyVersion: 1,
    level: 1,
    now: new Date(),
    runs: 0,
    secretRef: 'worldmap',
    secretVersion: 1,
    userID: 'user_2',
  });

  expect(second).toStrictEqual({ kind: 'avatar-name-taken' });

  await expect(
    ctx.db.selectFrom('avatars').select('userId').where('name', '=', 'qadup').execute(),
  ).resolves.toStrictEqual([{ userId: 'user_1' }]);
});

test('it reports a taken name to the losing one of two concurrent seeds', async () => {
  await using ctx = await setupTest();

  const input = {
    avatarName: 'qarace',
    entropy: { genesisSeed: '0123456789abcdef0123456789abcdef', userSeed: 7 },
    keyVersion: 1,
    level: 1,
    now: new Date(),
    runs: 0,
    secretRef: 'worldmap',
    secretVersion: 1,
  } as const;

  const outcomes = await Promise.all([
    applyQASeed(ctx.deps, { ...input, userID: 'user_1' }),
    applyQASeed(ctx.deps, { ...input, userID: 'user_2' }),
  ]);

  expect(outcomes.map((outcome) => outcome.kind)).toIncludeSameMembers([
    'avatar-name-taken',
    'created',
  ]);
});

test('it refuses runs when the registry has no active sim version', async () => {
  await using ctx = await setupTest();

  await expect(
    applyQASeed(ctx.deps, {
      avatarName: 'qanosim',
      entropy: { genesisSeed: '0123456789abcdef0123456789abcdef', userSeed: 7 },
      keyVersion: 1,
      level: 1,
      now: new Date(),
      runs: 1,
      secretRef: 'worldmap',
      secretVersion: 1,
      userID: 'user_1',
    }),
  ).rejects.toThrowWithMessage(Error, /no active version/u);
});
