import { expect, test } from 'bun:test';
import { createMemoryPlayStore } from './create-memory-play-store';
import { createWriter } from './store/create-writer';
import { createObservedPlayStore } from './test-utils/create-observed-play-store';
import { createStoreScenario } from './test-utils/create-store-scenario';

test('it reports only committed links and isolates a failing observer', async () => {
  const observed: Array<string> = [];

  const ctx = createStoreScenario(
    createObservedPlayStore((from, write) => {
      observed.push(from.avatarID);
      Object.assign(write.play, { lastLinkID: 'changed' });
      Object.assign(from, { avatarID: 'changed' });
      throw new Error('observer failed');
    }),
  );

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();
  const result = await ctx.close(before, 'z', 13);

  expect(result).toStrictEqual({ kind: 'saved' });

  const after = await ctx.read();

  expect(after.play.lastLinkID).toBe('z');

  const stale = await ctx.close(before, 'next', 14);

  expect(stale).toStrictEqual({ kind: 'moved' });

  const aborted = await ctx.store.writeLinks(ctx.point(after), {
    nowMs: 15,
    play: after.play,
    puts: [],
    get links(): never {
      throw new Error('interrupted');
    },
  });

  expect(aborted).toStrictEqual({ kind: 'cannot-save' });
  expect(observed).toStrictEqual(['a']);
});

test('it forwards a cold return only on a new absence through an observed writer', async () => {
  const ctx = createStoreScenario(
    createWriter(
      createObservedPlayStore(() => {}),
      'owner',
    ),
  );

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.store.writeReturn(ctx.point(before), 13, { cold: true });
  await ctx.store.writeReturn(ctx.point(before), 14, { cold: true });

  const pending = await ctx.read();

  expect(pending.summary.absence?.cutoffMs).toBe(13);

  await ctx.close(before, 'z', 14);

  const first = await ctx.read();

  await ctx.store.writeReturn(ctx.point(first), 20, { cold: true });

  const next = await ctx.read();

  expect(next.summary.absence?.id).not.toBe(first.summary.absence?.id);
  expect(next.summary.absence?.cutoffMs).toBe(20);
});

test('it counts the part of a skip that falls in the time away', async () => {
  const ctx = createStoreScenario(createMemoryPlayStore());

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.store.writeAbsence(ctx.point(before), 10);
  await ctx.store.writeReturn(ctx.point(before), 20);
  await ctx.skip(before, 20);

  const after = await ctx.read();

  expect(after.summary.absence?.skippedMs).toBe(10);
});

test('it counts no skip from before the time away', async () => {
  const ctx = createStoreScenario(createMemoryPlayStore());

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.store.writeAbsence(ctx.point(before), 10);
  await ctx.store.writeReturn(ctx.point(before), 20);
  await ctx.store.writeAbsence(ctx.point(before), 35);
  await ctx.skip(before, 20);

  const after = await ctx.read();

  expect(after.summary.absence?.skippedMs).toBe(0);
});

test('it forgets a skip once the player has been told of it', async () => {
  const ctx = createStoreScenario(createMemoryPlayStore());

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.store.writeAbsence(ctx.point(before), 10);
  await ctx.store.writeReturn(ctx.point(before), 20);
  await ctx.skip(before, 20);
  await ctx.store.acknowledgeCloses(ctx.point(before), []);

  const after = await ctx.read();

  expect(after.summary.absence?.skippedMs).toBe(0);
});

test('it keeps the skip of the newest time away while the player is told of an earlier one', async () => {
  const ctx = createStoreScenario(createMemoryPlayStore());

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.store.writeAbsence(ctx.point(before), 10);
  await ctx.close(before, 'z', 13);

  const closed = await ctx.read();

  await ctx.store.writeReturn(ctx.point(closed), 20);
  await ctx.store.writeAbsence(ctx.point(closed), 35);
  await ctx.store.writeReturn(ctx.point(closed), 60);
  await ctx.skip(closed, 60);

  const skipped = await ctx.read();

  await ctx.store.acknowledgeCloses(ctx.point(closed), ['z']);

  const after = await ctx.read();

  expect(skipped.summary.absence?.skippedMs).toBeGreaterThan(0);
  expect(after.summary.absence).toStrictEqual(skipped.summary.absence);
});

test('it lets go of a lost fight of an older history once the player has seen it', async () => {
  const ctx = createStoreScenario(createMemoryPlayStore());

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.store.writeAbsence(ctx.point(before), 10);
  await ctx.close(before, 'z', 13);

  const bases = ctx.signIn.bases.map((base) => ({
    ...base,
    identity: { ...base.identity, historyID: `${base.identity.historyID}-next` },
  }));

  await ctx.store.writeSignIn({ ...ctx.signIn, signInNumber: 2, nowMs: 20, bases });

  const replaced = await ctx.read();

  await ctx.store.acknowledgeCloses(ctx.point(replaced), ['z']);

  const after = await ctx.read();

  expect(replaced.summary.closes).toMatchObject([{ entryID: 'z', state: 'lost', seen: false }]);
  expect(after.summary.closes).toStrictEqual([]);
});

test('it checks the target and writer before confirming a later prefix through an observed store', async () => {
  const observed: Array<string> = [];

  const root = createObservedPlayStore((from) => {
    observed.push(from.avatarID);
  });

  let current = true;
  const ctx = createStoreScenario(createWriter(root, 'owner', () => current));

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.close(before, 'z', 14);

  const first = await ctx.read();

  await ctx.close(first, 'later', 18);
  await ctx.reply('later', 19);

  const confirmed = await ctx.store.hasStored(first);

  const generation = await ctx.store.hasStored({
    ...first,
    summary: { ...first.summary, generation: first.summary.generation + 1 },
  });

  const history = await ctx.store.hasStored({
    ...first,
    identity: { ...first.identity, historyID: 'other' },
  });

  const account = await ctx.store.hasStored({
    ...first,
    identity: { ...first.identity, accountID: 'other' },
  });

  const avatar = await ctx.store.hasStored({
    ...first,
    identity: { ...first.identity, avatarID: 'b' },
  });

  const latest = await ctx.read();

  current = false;

  const revoked = await ctx.store.hasStored(first);
  const rejected = await ctx.close(latest, 'blocked', 22);
  const after = await ctx.read();

  expect(observed).toStrictEqual(['a', 'a']);
  expect(after).toStrictEqual(latest);
  expect(rejected.kind).toBe('moved');
  expect(confirmed).toBe(true);

  expect([generation, history, account, avatar, revoked]).toStrictEqual([
    false,
    false,
    false,
    false,
    false,
  ]);
});
