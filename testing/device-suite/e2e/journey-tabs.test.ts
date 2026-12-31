import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { readSaved } from '../src/pages/read-saved';
import { startSignedIn } from '../src/start-signed-in';

async function setupTest() {
  const signedIn = await startSignedIn();

  onTestFinished(signedIn.stop);

  return signedIn;
}

// 63
test.each([1, 2])(
  'it starts one fight when two tabs tap at once, the second of build %i',
  async (build) => {
    const ctx = await setupTest();
    const other = await ctx.home.openPage(build);

    const answers = await Promise.all([
      ctx.page.startStage(ctx.start),
      other.startStage(ctx.start),
    ]);

    const first = await readSaved(ctx.page, ctx.avatarID);
    const second = await readSaved(other, ctx.avatarID);

    expect({
      written: answers.filter((answer) => answer.kind === 'written').length,
      refused: answers.filter((answer) => answer.kind === 'refused').length,
      open: second.play.openStage?.entryID,
    }).toStrictEqual({ written: 1, refused: 1, open: first.play.openStage?.entryID });
  },
);

// 63
test.each([1, 2])(
  'it plays on in the other tab, of build %i, when the one that plays dies',
  async (build) => {
    const ctx = await setupTest();
    const other = await ctx.home.openPage(build);

    await ctx.page.startStage(ctx.start);

    const before = await readSaved(ctx.page, ctx.avatarID);

    // the save drops a fight that is paid, so none is until the test has read it
    ctx.world.interfere((name, send) =>
      name === 'deliver' ? Promise.resolve(new Response(null, { status: 503 })) : send(),
    );

    await ctx.page.close();
    await ctx.world.skip(8000);

    const closes = await waitFor(async () => {
      const saved = await readSaved(other, ctx.avatarID);

      expect(saved.summary.closes).not.toBeEmpty();

      return saved.summary.closes;
    });

    ctx.world.interfere((_name, send) => send());

    const stale = await other.leaveStage({
      avatarID: ctx.avatarID,
      stageID: before.play.openStage?.stageID ?? '',
    });

    const sent = await other.sendAll();
    const paid = await ctx.waitForPaid(1);

    expect({ stale, sent, paid: paid[0] }).toStrictEqual({
      // the fight is over by then, so the leave ends its repeat
      stale: { kind: 'written' },
      sent: { kind: 'sent' },
      paid: closes[0]?.entryID,
    });
  },
);

// 63
test('it says that another tab plays to a page of another build, until the first one closes', async () => {
  const ctx = await setupTest();
  const other = await ctx.home.openPage(2);

  await other.startWatch(ctx.avatarID);

  const readDoing = async () => {
    const items = await other.readItems();

    return items.findLast((item) => item.kind === 'status')?.status.doing.kind;
  };

  await waitFor(async () => {
    invariant((await readDoing()) === 'other-tab-plays');
  });

  const refused = await other.startStage(ctx.start);

  await ctx.page.close();

  await waitFor(async () => {
    invariant((await readDoing()) === 'idle');
  });

  const written = await other.startStage(ctx.start);

  expect({ refused, written }).toStrictEqual({
    refused: { kind: 'refused', reason: 'other-tab-plays' },
    written: { kind: 'written' },
  });
});
