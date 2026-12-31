import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { chooseAvatar } from '../src/pages/choose-avatar';
import { readSaved } from '../src/pages/read-saved';
import { savedRowSchema } from '../src/saved-row-schema';
import { startSignedIn } from '../src/start-signed-in';

async function setupTest() {
  const signedIn = await startSignedIn();

  onTestFinished(signedIn.stop);

  return signedIn;
}

// 5
test('it keeps two unsent fights through a restart, and each is paid once, in order', async () => {
  const ctx = await setupTest();

  ctx.world.setConnected(false);

  const played = await ctx.playFights(2);
  const before = await readSaved(ctx.page, ctx.avatarID);

  await ctx.home.kill();

  const page = await ctx.home.openPage();
  const after = await readSaved(page, ctx.avatarID);

  ctx.world.setConnected(true);

  await page.sendAll();

  const paid = await ctx.waitForPaid(2);

  expect({ xp: after.play.core, paid: paid.slice(0, 2) }).toStrictEqual({
    xp: before.play.core,
    paid: played,
  });
});

// 8
test('it resumes an open fight after a restart with no connection, and gives another device the same state', async () => {
  const ctx = await setupTest();

  await ctx.page.startStage(ctx.start);

  const before = await readSaved(ctx.page, ctx.avatarID);

  ctx.world.setConnected(false);

  await ctx.home.kill();

  const page = await ctx.home.openPage();
  const resumed = await readSaved(page, ctx.avatarID);

  await ctx.world.skip(8000);

  const ended = await waitFor(async () => {
    const saved = await readSaved(page, ctx.avatarID);

    invariant(saved.summary.closes.length > 0 && saved.play.openStage === null);

    return saved;
  });

  ctx.world.setConnected(true);

  await page.sendAll();
  await ctx.waitForPaid(1);
  await ctx.home.kill();

  const other = await ctx.openHome();

  await other.signInAs('simulator');

  const second = await other.openPage();

  await chooseAvatar(second, ctx.avatarID);

  const moved = await readSaved(second, ctx.avatarID);

  expect({
    resumed: resumed.play.openStage?.stageID,
    core: moved.play.core,
    tip: moved.play.tipEntryID,
  }).toStrictEqual({
    resumed: before.play.openStage?.stageID,
    core: ended.play.core,
    tip: ended.play.tipEntryID,
  });
});

// 8, 44
test.each([
  ['the reply to its start is lost', 1],
  ['the reply to its end is lost', 2],
])('it is paid once for a fight when %s', async (_name, lostDelivery) => {
  const ctx = await setupTest();

  let deliveries = 0;

  ctx.world.interfere(async (name, send) => {
    const reply = await send();

    deliveries += name === 'deliver' ? 1 : 0;

    return name === 'deliver' && deliveries === lostDelivery
      ? new Response(null, { status: 503 })
      : reply;
  });

  const [played] = await ctx.playFights(1);

  await ctx.world.skip(2000);
  await ctx.page.sendAll();

  const paid = await ctx.waitForPaid(1);

  expect(paid.filter((id) => id === played)).toHaveLength(1);
});

// 9
test('it sends what waits by itself once the connection is back', async () => {
  const ctx = await setupTest();

  ctx.world.setConnected(false);

  const [played] = await ctx.playFights(1);
  const sent = await ctx.page.sendAll();

  ctx.world.setConnected(true);

  // the longest wait between two tries
  await ctx.world.skip(60_000);

  const paid = await ctx.waitForPaid(1);

  expect({ sent, first: paid[0] }).toStrictEqual({ sent: { kind: 'no-answer' }, first: played });
});

// 9
test('it goes on with its repeat after a restart with no connection', async () => {
  const ctx = await setupTest();

  ctx.world.setConnected(false);

  await ctx.playFights(1);
  await ctx.home.kill();

  const page = await ctx.home.openPage();
  const before = await readSaved(page, ctx.avatarID);

  await ctx.world.skip(60_000);

  await waitFor(async () => {
    const saved = await readSaved(page, ctx.avatarID);

    expect(saved.summary.closes.length).toBeGreaterThan(before.summary.closes.length + 3);
  });
});

// 19
test('it sends hours of play in several requests, and keeps what landed before a cut', async () => {
  const ctx = await setupTest();

  let deliveries = 0;

  ctx.world.setConnected(false);

  await ctx.page.startStage(ctx.start);
  await ctx.home.kill();

  // enough for two requests, which hold 256 KB each
  await ctx.world.skip(15 * 60_000);

  const page = await ctx.home.openPage();

  await page.startWatch(ctx.avatarID);

  // a browser saves the hundred fights in 3 to 6 seconds
  await waitFor(
    async () => {
      const items = await page.readItems();

      const doings = items.flatMap((item) =>
        item.kind === 'status' ? item.status.doing.kind : [],
      );

      expect(doings).toContain('catching-up');
      expect(doings.at(-1)).not.toBe('catching-up');
    },
    { timeoutMs: 20_000 },
  );

  ctx.world.interfere((name, send) => {
    deliveries += name === 'deliver' ? 1 : 0;

    return name === 'deliver' && deliveries > 1
      ? Promise.resolve(new Response(null, { status: 503 }))
      : send();
  });

  ctx.world.setConnected(true);

  const cut = await page.sendAll();
  const between = await readSaved(page, ctx.avatarID);

  ctx.world.interfere((_name, send) => send());

  await ctx.world.skip(10_000);

  const whole = await page.sendAll();

  // the repeat plays on, so its newest step may still be on its way
  await waitFor(async () => {
    const after = await readSaved(page, ctx.avatarID);

    expect(after.sent.lastStoredID).toBe(after.play.lastLinkID);
  });

  expect({
    cut,
    isPartKept: between.sent.lastStoredID !== null && deliveries > 1,
    whole,
  }).toStrictEqual({
    cut: { kind: 'no-answer' },
    isPartKept: true,
    whole: { kind: 'sent' },
  });
});

// 44
test('it is paid once for each fight through busy, lost and late replies', async () => {
  const ctx = await setupTest();

  const troubles = ['busy', 'lost', 'late'];
  const hasGivenUp = Promise.withResolvers<void>();

  ctx.world.interfere(async (name, send) => {
    if (name !== 'deliver') {
      return send();
    }

    const trouble = troubles.shift();

    if (trouble === 'busy') {
      return new Response(null, { status: 503 });
    }

    const reply = await send();

    if (trouble === 'late') {
      await hasGivenUp.promise;
    }

    return trouble === 'lost' ? new Response(null, { status: 503 }) : reply;
  });

  const played = await ctx.playFights(2);

  await ctx.stopRepeat();

  // each trouble makes the device wait before it sends again
  await waitFor(async () => {
    await ctx.world.skip(5000);

    expect(troubles).toBeEmpty();
  });

  // the device waits 15 seconds for a reply
  await ctx.world.skip(16_000);

  hasGivenUp.resolve();

  await ctx.page.sendAll();

  const paid = await ctx.waitForPaid(2);

  expect({ troubles, paid: paid.filter((id) => played.includes(id)) }).toStrictEqual({
    troubles: [],
    paid: played,
  });
});

// 46
test('it drops the links of a fight three days after it landed, and keeps an unsent one', async () => {
  const ctx = await setupTest();
  const [first = ''] = await ctx.playFights(1);

  await ctx.stopRepeat();
  await ctx.page.sendAll();
  await ctx.waitForPaid(1);

  ctx.world.setConnected(false);

  await ctx.world.skip(2 * 86_400_000);

  const [second = ''] = await ctx.playFights(1);

  await ctx.stopRepeat();
  await ctx.world.skip(86_400_000 + 60_000);
  await ctx.home.kill();

  const page = await ctx.home.openPage();

  // it cleans up before it sends anything
  await page.sendAll();
  await ctx.home.kill();

  const rows = await ctx.home.readRows();

  const links = JSON.stringify(rows.filter((row) => row.table === 'link'));

  expect({ hasFirst: links.includes(first), hasSecond: links.includes(second) }).toStrictEqual({
    hasFirst: false,
    hasSecond: true,
  });
});

// 60
test('it is paid nothing for a history whose middle was changed in the save', async () => {
  const ctx = await setupTest();

  ctx.world.setConnected(false);

  const played = await ctx.playFights(1);

  await ctx.home.kill();

  const rows = await ctx.home.readRows();

  const link = rows.find((row) => JSON.stringify(row).includes('"kind":"step"'));

  invariant(link);

  const changed = JSON.stringify(link).replace('"atMs":1251', '"atMs":1250');

  await ctx.home.writeRow(savedRowSchema.parse(JSON.parse(changed)));

  ctx.world.setConnected(true);

  const page = await ctx.home.openPage();

  await page.sendAll();

  const notices = await waitFor(async () => {
    const found = await page.readNotices();

    invariant(!('kind' in found) && found.length > 0);

    return found;
  });

  await ctx.world.skip(20_000);

  const paid = await ctx.waitForPaid(0);

  expect(notices.map((notice) => notice.reason)).toStrictEqual(['malformed']);
  expect(paid).not.toContain(played[0]);
});
