import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { readSaved } from '../src/pages/read-saved';
import { startSignedIn } from '../src/start-signed-in';

async function setupTest() {
  const signedIn = await startSignedIn();

  onTestFinished(signedIn.stop);

  return signedIn;
}

// 4
test('it answers a start that came before the save had loaded, and plays it once', async () => {
  const ctx = await setupTest();

  await ctx.home.kill();

  const page = await ctx.home.openPage();
  const answer = await page.startStage(ctx.start);
  const saved = await readSaved(page, ctx.avatarID);

  expect({ answer, open: saved.play.openStage?.stageID }).toStrictEqual({
    answer: { kind: 'written' },
    open: expect.any(String),
  });
});

// 4
test('it refuses a start on a device that has nothing saved', async () => {
  const ctx = await setupTest();
  const home = await ctx.openHome();
  const page = await home.openPage();
  const answer = await page.startStage(ctx.start);

  expect(answer).toStrictEqual({ kind: 'refused', reason: 'signed-out' });
});

// 56
test('it refuses a start from a page that still shows no fight while one is open', async () => {
  const ctx = await setupTest();

  await ctx.page.startStage(ctx.start);

  const before = await readSaved(ctx.page, ctx.avatarID);
  const answer = await ctx.page.startStage(ctx.start);
  const after = await readSaved(ctx.page, ctx.avatarID);

  expect({ answer, play: after.play }).toStrictEqual({
    answer: { kind: 'refused', reason: 'another-fight-is-open' },
    play: before.play,
  });
});

// 10
test('it says that it cannot save, keeps the save as it was, and starts once there is room', async () => {
  const ctx = await setupTest();
  const before = await readSaved(ctx.page, ctx.avatarID);

  await ctx.world.apply({ isDiskFull: true });

  const stopped = await ctx.page.startStage(ctx.start);
  const between = await readSaved(ctx.page, ctx.avatarID);

  await ctx.world.apply({ isDiskFull: false });

  const written = await ctx.page.startStage(ctx.start);

  await ctx.home.kill();

  const page = await ctx.home.openPage();
  const after = await readSaved(page, ctx.avatarID);

  expect({
    stopped,
    isUnchanged: Bun.deepEquals(between.play, before.play),
    written,
    isOpen: after.play.openStage !== null,
  }).toStrictEqual({
    stopped: { kind: 'stopped', reason: 'cannot-save' },
    isUnchanged: true,
    written: { kind: 'written' },
    isOpen: true,
  });
});

// 21
test.each(['link', 'avatar', 'meta'])(
  'it has the fight and its repeat or neither after it dies while the start saves its %s row',
  async (table) => {
    const ctx = await setupTest();
    const before = await readSaved(ctx.page, ctx.avatarID);

    await ctx.world.apply({ dieAt: { table, after: 0 } });

    const [answer] = await Promise.all([
      ctx.page.startStage(ctx.start).catch(() => null),
      ctx.home.waitForDeath(),
    ]);

    await ctx.world.apply({ dieAt: null });

    const page = await ctx.home.openPage();
    const after = await readSaved(page, ctx.avatarID);
    const written = await page.startStage(ctx.start);
    const retried = await readSaved(page, ctx.avatarID);

    expect({
      isAnswered: answer?.kind === 'written',
      open: after.play.openStage,
      plan: after.play.plan,
      written,
      isOpen: retried.play.openStage !== null,
      repeats: retried.play.plan?.repeats,
    }).toStrictEqual({
      isAnswered: false,
      open: null,
      plan: before.play.plan,
      written: { kind: 'written' },
      isOpen: true,
      repeats: ctx.start.run,
    });
  },
);

// 21
test('it plays a fight to its end again after it dies while the end saves', async () => {
  const ctx = await setupTest();

  await ctx.page.startStage(ctx.start);

  // the end of the fight is the next link
  await ctx.world.apply({ dieAt: { table: 'link', after: 0 } });
  await Promise.all([ctx.world.skip(8000), ctx.home.waitForDeath()]);
  await ctx.world.apply({ dieAt: null });

  const page = await ctx.home.openPage();

  await waitFor(async () => {
    const saved = await readSaved(page, ctx.avatarID);

    expect(saved.summary.closes.length).toBeGreaterThan(0);
  });

  const [first] = await ctx.waitForPaid(1);
  const saved = await readSaved(page, ctx.avatarID);

  expect(first).toBe(saved.summary.closes[0]?.entryID);
});
