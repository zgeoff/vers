import { expect, test } from 'bun:test';
import { createContentVersion } from '@vers/content-registry';
import { createMockContentDocument } from '@vers/contract-activity/test-utils';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedSimVersion } from '@vers/sim-registry/test-utils';
import invariant from 'tiny-invariant';
import { applyQAReset } from './apply-qa-reset';
import { applyQASeed } from './apply-qa-seed';

// the seed and the reset each commit in their own interactive transaction, which the default
// transaction-isolation handle can't nest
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

test('it clears the activity history and returns the avatar to level 1', async () => {
  await using ctx = await setupTest();

  await seedSimVersion(ctx, { status: 'active' });
  await createContentVersion(ctx.db, createMockContentDocument({ contentVersion: '2' }));

  const seeded = await applyQASeed(ctx.deps, {
    avatarName: 'qareset',
    entropy: { genesisSeed: '0123456789abcdef0123456789abcdef', userSeed: 7 },
    keyVersion: 1,
    level: 4,
    now: new Date(),
    runs: 1,
    secretRef: 'worldmap',
    secretVersion: 1,
    userID: 'user_1',
  });

  invariant(seeded.kind === 'created', 'a free name always gets an avatar');

  const avatarID = seeded.account.avatar.id;

  const reset = await applyQAReset(ctx.db, { all: false, userID: 'user_1' });

  expect(reset).toStrictEqual({ activities: 1, avatars: 1 });

  await expect(
    ctx.db
      .selectFrom('avatars')
      .select(['isQa', 'level', 'xp'])
      .where('id', '=', avatarID)
      .executeTakeFirst(),
  ).resolves.toStrictEqual({ isQa: true, level: 1, xp: 0 });

  await expect(
    ctx.db.selectFrom('activities').select('id').where('avatarId', '=', avatarID).execute(),
  ).resolves.toBeEmpty();

  await expect(
    ctx.db
      .selectFrom('activityChains')
      .select('scopeId')
      .where('avatarId', '=', avatarID)
      .execute(),
  ).resolves.toBeEmpty();

  await expect(
    ctx.db.selectFrom('avatarGrants').select('key').where('avatarId', '=', avatarID).execute(),
  ).resolves.toBeEmpty();

  await expect(
    ctx.db.selectFrom('avatarItems').select('baseId').where('avatarId', '=', avatarID).execute(),
  ).resolves.toBeEmpty();
});

test("it removes one user's avatars and runs, and keeps another user's, when asked for all", async () => {
  await using ctx = await setupTest();

  await seedSimVersion(ctx, { status: 'active' });
  await createContentVersion(ctx.db, createMockContentDocument({ contentVersion: '2' }));

  await applyQASeed(ctx.deps, {
    avatarName: 'qagone',
    entropy: { genesisSeed: '0123456789abcdef0123456789abcdef', userSeed: 7 },
    keyVersion: 1,
    level: 1,
    now: new Date(),
    runs: 1,
    secretRef: 'worldmap',
    secretVersion: 1,
    userID: 'user_1',
  });

  await applyQASeed(ctx.deps, {
    avatarName: 'qakept',
    entropy: { genesisSeed: '0123456789abcdef0123456789abcdef', userSeed: 7 },
    keyVersion: 1,
    level: 1,
    now: new Date(),
    runs: 0,
    secretRef: 'worldmap',
    secretVersion: 1,
    userID: 'user_2',
  });

  const reset = await applyQAReset(ctx.db, { all: true, userID: 'user_1' });

  expect(reset).toStrictEqual({ activities: 1, avatars: 1 });

  await expect(ctx.db.selectFrom('avatars').select('name').execute()).resolves.toStrictEqual([
    { name: 'qakept' },
  ]);

  await expect(
    ctx.db.selectFrom('activeAvatars').select('userId').execute(),
  ).resolves.toStrictEqual([{ userId: 'user_2' }]);

  await expect(
    ctx.db.selectFrom('activityChains').select('avatarId').execute(),
  ).resolves.toBeEmpty();
});

test('it reports nothing removed for a user with no avatar', async () => {
  await using ctx = await setupTest();

  await expect(applyQAReset(ctx.db, { all: true, userID: 'user_missing' })).resolves.toStrictEqual({
    activities: 0,
    avatars: 0,
  });
});
