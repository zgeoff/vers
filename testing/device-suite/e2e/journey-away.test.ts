import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { readSaved } from '../src/pages/read-saved';
import { waitForFrame } from '../src/pages/wait-for-frame';
import { readPlayedMs } from '../src/read-played-ms';
import { startSignedIn } from '../src/start-signed-in';

async function setupTest() {
  const signedIn = await startSignedIn({ hasLongFights: true });

  onTestFinished(signedIn.stop);

  return signedIn;
}

// 17
test('it plays one day of two days away with no connection, and the game takes all of it', async () => {
  const ctx = await setupTest();

  await ctx.page.sendAll();

  ctx.world.setConnected(false);

  await ctx.page.setAfterDefeat({ afterDefeat: 'retry' });
  await ctx.page.startStage(ctx.start);
  await ctx.home.kill();
  await ctx.world.skip(2 * 86_400_000);

  const page = await ctx.home.openPage();

  await page.startWatch(ctx.avatarID);

  // a browser plays the day in 3 to 6 seconds
  const played = await waitFor(
    async () => {
      const items = await page.readItems();

      const status = items.findLast((item) => item.kind === 'status')?.status;

      expect(status?.doing).toStrictEqual({ kind: 'stopped', reason: 'no-time-left' });

      return readSaved(page, ctx.avatarID);
    },
    { timeoutMs: 20_000 },
  );

  ctx.world.setConnected(true);

  const sent = await page.sendAll();

  // the game took the day, so the repeat goes on by itself
  const after = await waitFor(async () => {
    const saved = await readSaved(page, ctx.avatarID);

    invariant(saved.play.openStage !== null);

    return saved;
  });

  const unsent = after.summary.closes.filter((close) => close.state === 'unsent');

  expect({ open: played.play.openStage, sent, unsent }).toStrictEqual({
    open: null,
    sent: { kind: 'sent' },
    unsent: [],
  });

  // the last fight could run for 30 minutes after its cost of five seconds
  expect(readPlayedMs(played.play.core)).toBeWithin(84_595_000, 86_400_001);

  // the other day, less the fight that was open when the game closed. The clock runs on meanwhile
  expect(played.summary.absence?.skippedMs).toBeWithin(84_595_000, 86_460_001);
});

test('it says that it plays, and not that it catches up, in a fight of over a minute', async () => {
  const ctx = await setupTest();

  await ctx.page.startStage(ctx.start);
  await ctx.world.skip(40_000);

  await waitForFrame(ctx.page, 30_000);

  await ctx.world.skip(40_000);

  await waitForFrame(ctx.page, 70_000);

  const items = await ctx.page.readItems();

  const doings = items.flatMap((item) => (item.kind === 'status' ? [item.status.doing.kind] : []));

  expect(new Set(doings)).toStrictEqual(new Set(['idle', 'fight-starts', 'playing']));
});

// 62
test("it plays a long fight to the end that the game's own replay finds", async () => {
  const ctx = await setupTest();

  await ctx.page.startStage(ctx.start);
  await ctx.world.skip(20 * 60_000);

  const closes = await waitFor(async () => {
    const saved = await readSaved(ctx.page, ctx.avatarID);

    expect(saved.summary.closes).not.toBeEmpty();

    return saved.summary.closes;
  });

  await ctx.page.sendAll();

  const paid = await ctx.waitForPaid(1);

  expect(paid[0]).toBe(closes[0]?.entryID);
});

// 39
test('it stops the repeat when the player leaves a fight that waits for its start', async () => {
  const ctx = await setupTest();
  const answer = await ctx.stopRepeat();

  await ctx.world.skip(60_000);

  const saved = await readSaved(ctx.page, ctx.avatarID);

  expect({ answer, open: saved.play.openStage, repeats: saved.play.plan?.repeats }).toStrictEqual({
    answer: { kind: 'written' },
    open: null,
    repeats: null,
  });
});

// 39
test.each([
  ['with a connection', true],
  ['with no connection', false],
])(
  'it stops the repeat when the player leaves during a catch-up %s',
  async (_name, isConnected) => {
    const ctx = await setupTest();

    await ctx.page.startStage(ctx.start);

    const before = await readSaved(ctx.page, ctx.avatarID);

    const stageID = before.play.openStage?.stageID ?? '';

    ctx.world.setConnected(isConnected);

    await ctx.home.kill();
    await ctx.world.skip(600_000);

    const page = await ctx.home.openPage();
    const answer = await page.leaveStage({ avatarID: ctx.avatarID, stageID });
    const left = await readSaved(page, ctx.avatarID);

    await ctx.world.skip(3_600_000);

    const after = await readSaved(page, ctx.avatarID);

    expect({ answer, repeats: left.play.plan?.repeats, tip: after.play.tipEntryID }).toStrictEqual({
      answer: { kind: 'written' },
      repeats: null,
      tip: left.play.tipEntryID,
    });
  },
);
