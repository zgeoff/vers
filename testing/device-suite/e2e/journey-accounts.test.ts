import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { chooseAvatar } from '../src/pages/choose-avatar';
import { readSaved } from '../src/pages/read-saved';
import { startSignedIn } from '../src/start-signed-in';

async function setupTest() {
  const signedIn = await startSignedIn();

  onTestFinished(signedIn.stop);

  return signedIn;
}

// 64
test('it refuses another avatar while one fights, then plays it, and keeps the play of both', async () => {
  const ctx = await setupTest();
  const otherID = await ctx.createAvatar('Thorn');

  await ctx.page.startStage(ctx.start);

  const during = await ctx.page.chooseAvatar({ avatarID: otherID });
  const open = await readSaved(ctx.page, ctx.avatarID);

  await ctx.page.leaveStage({
    avatarID: ctx.avatarID,
    stageID: open.play.openStage?.stageID ?? '',
  });

  await chooseAvatar(ctx.page, otherID);

  const first = await readSaved(ctx.page, ctx.avatarID);
  const [played] = await ctx.playFights(1, ctx.page, otherID);
  const firstAfter = await readSaved(ctx.page, ctx.avatarID);

  await ctx.page.sendAll();

  const paid = await ctx.waitForPaid(1, otherID);
  const none = await ctx.waitForPaid(0);

  expect({
    during,
    first: firstAfter.play,
    paid: paid[0],
    isOwn: !none.includes(played ?? ''),
  }).toStrictEqual({
    during: { kind: 'refused', reason: 'another-avatar-is-playing' },
    first: first.play,
    paid: played,
    isOwn: true,
  });
});

test("it carries a screen's own call to the game as the player who is signed in", async () => {
  const ctx = await setupTest();

  const avatarID = ctx.avatarID;
  const accountID = 'simulator';

  await ctx.createAvatar('Thorn', 'other');

  const taken = await ctx.page.server.renameAvatar({
    accountID,
    input: { avatarID, name: 'thorn' },
  });

  const renamed = await ctx.page.server.renameAvatar({
    accountID,
    input: { avatarID, name: 'Rue' },
  });

  await ctx.home.signInAs('other');

  const late = await ctx.page.server.renameAvatar({
    accountID,
    input: { avatarID, name: 'Moss' },
  });

  const others = await ctx.page.server.renameAvatar({
    accountID: 'other',
    input: { avatarID, name: 'Moss' },
  });

  const listed = await ctx.world.readGame((game) => game.listAvatars());

  expect({
    taken,
    renamed,
    late,
    others,
    names: listed.map((avatar) => avatar.name),
  }).toStrictEqual({
    taken: { kind: 'answered', value: { kind: 'name-taken' } },
    renamed: { kind: 'answered', value: { kind: 'renamed' } },
    late: { kind: 'session-expired' },
    others: { kind: 'not-found' },
    names: ['Rue'],
  });
});

// 65
test("it shows one account nothing of another's save, and sends the first one's play when it is back", async () => {
  const ctx = await setupTest();

  await ctx.createAvatar('Thorn', 'other');

  ctx.world.setConnected(false);

  const [played] = await ctx.playFights(1);

  ctx.world.setConnected(true);

  // each delivery of the first account fails, so its play still waits when the other one signs in
  ctx.world.interfere((name, send) =>
    name === 'deliver' ? Promise.resolve(new Response(null, { status: 503 })) : send(),
  );

  await ctx.home.signInAs('other');

  const signedIn = await ctx.page.signIn();
  const others = await ctx.page.listAvatars();
  const hidden = await ctx.page.readAvatar({ avatarID: ctx.avatarID });

  ctx.world.interfere((_name, send) => send());

  await ctx.home.signInAs('simulator');
  await ctx.page.signIn();

  await chooseAvatar(ctx.page, ctx.avatarID);

  await ctx.page.sendAll();

  const paid = await ctx.waitForPaid(1);

  expect({
    signedIn,
    others,
    hidden,
    paid: paid[0],
  }).toStrictEqual({
    signedIn: { kind: 'signed-in' },
    others: [],
    hidden: null,
    paid: played,
  });
});

// 66
test('it stops, tells the player and keeps the rest when an avatar is deleted during its fight', async () => {
  const ctx = await setupTest();
  const otherID = await ctx.createAvatar('Thorn');

  await ctx.page.startStage(ctx.start);
  await ctx.world.readGame((game) => game.deleteAvatar({ avatarID: ctx.avatarID, name: 'Sage' }));
  await ctx.world.skip(8000);

  const notices = await waitFor(async () => {
    const found = await ctx.page.readNotices();

    invariant(!('kind' in found) && found.length > 0);

    return found;
  });

  const listed = await ctx.page.listAvatars();

  invariant(!('kind' in listed));

  await chooseAvatar(ctx.page, otherID);

  const played = await ctx.playFights(1, ctx.page, otherID);

  expect({
    reasons: notices.map((notice) => notice.reason),
    isListed: listed.some((avatar) => avatar.avatarID === ctx.avatarID),
    played: played.length,
  }).toStrictEqual({ reasons: ['avatar-deleted'], isListed: false, played: 1 });
});

// 67
test('it never brings back a deleted avatar from a device that still held its play', async () => {
  const ctx = await setupTest();

  ctx.world.setConnected(false);

  await ctx.playFights(1);
  await ctx.world.readGame((game) => game.deleteAvatar({ avatarID: ctx.avatarID, name: 'Sage' }));

  ctx.world.setConnected(true);

  await ctx.page.sendAll();

  await waitFor(async () => {
    const saved = await ctx.page.readAvatar({ avatarID: ctx.avatarID });

    expect(saved).toBeNull();
  });

  await ctx.home.kill();

  const page = await ctx.home.openPage();
  const answer = await page.chooseAvatar({ avatarID: ctx.avatarID });
  const listed = await page.listAvatars();
  const game = await ctx.world.readGame((client) => client.listAvatars());

  expect({ answer, listed, game }).toStrictEqual({
    answer: { kind: 'refused', reason: 'needs-connection' },
    listed: [],
    game: [],
  });
});

// 15
test('it signs out only for the play that the player agreed to lose, and keeps none of it', async () => {
  const ctx = await setupTest();

  // the game answers, and no delivery reaches it
  ctx.world.interfere((name, send) =>
    name === 'deliver' ? Promise.resolve(new Response(null, { status: 503 })) : send(),
  );

  const before = await readSaved(ctx.page, ctx.avatarID);

  await ctx.playFights(1);

  const warned = await ctx.page.readUnsent();

  // the player reads the warning, cancels, and plays on
  await ctx.playFights(1);

  const more = await ctx.page.signOut({ accountID: 'simulator', unsentFights: 1 });
  const out = await ctx.page.signOut({ accountID: 'simulator', unsentFights: 2 });

  await ctx.home.signInAs(null);

  const listed = await ctx.page.listAvatars();

  ctx.world.interfere((_name, send) => send());

  await ctx.home.signInAs('simulator');
  await ctx.page.signIn();

  await chooseAvatar(ctx.page, ctx.avatarID);

  const back = await readSaved(ctx.page, ctx.avatarID);

  expect({ warned, more, out, listed, core: back.play.core }).toStrictEqual({
    warned: { accountID: 'simulator', fights: 1, playedMs: expect.any(Number) },
    more: { kind: 'more-unsent', unsent: { fights: 2, playedMs: expect.any(Number) } },
    out: { kind: 'signed-out' },
    listed: [],
    core: before.play.core,
  });
});
