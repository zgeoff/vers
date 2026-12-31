import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { chooseAvatar } from '../src/pages/choose-avatar';
import { readSaved } from '../src/pages/read-saved';
import { waitForFrame } from '../src/pages/wait-for-frame';
import { startSignedIn } from '../src/start-signed-in';

async function setupTest() {
  const signedIn = await startSignedIn({ hasLongFights: true });

  onTestFinished(signedIn.stop);

  return signedIn;
}

// 14
test('it plays on from what the game holds after the storage was erased', async () => {
  const ctx = await setupTest();

  await ctx.stopRepeat();
  await ctx.page.sendAll();

  const landed = await readSaved(ctx.page, ctx.avatarID);

  ctx.world.setConnected(false);

  await ctx.stopRepeat();
  await ctx.home.kill();
  await ctx.home.eraseStorage();

  ctx.world.setConnected(true);

  await ctx.home.signInAs('simulator');

  const page = await ctx.home.openPage();

  await chooseAvatar(page, ctx.avatarID);

  const back = await readSaved(page, ctx.avatarID);
  const written = await page.startStage(ctx.start);

  expect({ tip: back.play.tipEntryID, core: back.play.core, written }).toStrictEqual({
    tip: landed.play.tipEntryID,
    core: landed.play.core,
    written: { kind: 'written' },
  });
});

// 68
test('it stops at a damaged step, says so, and plays again once the player starts over', async () => {
  const ctx = await setupTest();

  await ctx.page.startStage(ctx.start);

  // the second wave begins at 14 minutes, with a step that is saved before the page sees its frame
  await ctx.world.skip(15 * 60_000);

  await waitForFrame(ctx.page, 14 * 60_000);

  const open = await readSaved(ctx.page, ctx.avatarID);

  await ctx.home.kill();

  const rows = await ctx.home.readRows();

  const step = rows.find((row) => row.table === 'step');

  invariant(step);

  await ctx.home.writeRow({ ...step, value: null });

  const page = await ctx.home.openPage();

  await page.startWatch(ctx.avatarID);

  await waitFor(async () => {
    const items = await page.readItems();

    const status = items.findLast((item) => item.kind === 'status')?.status;

    expect(status?.doing).toStrictEqual({ kind: 'stopped', reason: 'step-differs' });
  });

  const written = await page.startStage({
    ...ctx.start,
    leavesStageID: open.play.openStage?.stageID ?? null,
  });

  const after = await readSaved(page, ctx.avatarID);

  expect({
    written,
    isNew: after.play.openStage?.entryID !== open.play.openStage?.entryID,
    faults: [...new Set(ctx.world.faults)],
  }).toStrictEqual({ written: { kind: 'written' }, isNew: true, faults: ['step-differs'] });
});
