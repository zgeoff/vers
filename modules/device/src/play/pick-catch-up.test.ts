import { expect, test } from 'bun:test';
import { pickCatchUp } from './pick-catch-up';

function setupTest() {
  const plan = {
    number: 1,
    afterDefeat: 'stop',
    atBreak: 'go-on',
    repeats: { kind: 'start', nodeID: '0_0', activityID: 'map-fight' },
  } as const;

  return {
    avatar: {
      identity: { avatarID: 'a' },
      play: { core: null, openStage: null, playedUntilMs: 1000, plan },
    },
  };
}

test('it tells how far play has come once it is over a minute behind', () => {
  const ctx = setupTest();
  const started = pickCatchUp({ catchUpFrom: null, reached: null }, ctx.avatar, 61_001);
  const going = pickCatchUp({ catchUpFrom: 400, reached: null }, ctx.avatar, 61_001);
  const near = pickCatchUp({ catchUpFrom: null, reached: null }, ctx.avatar, 61_000);

  expect({ started, going, near }).toStrictEqual({
    started: { kind: 'catching-up', fromMs: 1000, atMs: 1000, toMs: 61_001 },
    going: { kind: 'catching-up', fromMs: 400, atMs: 1000, toMs: 61_001 },
    near: null,
  });
});

test("it counts from the avatar's own last turn that left nothing to play", () => {
  const ctx = setupTest();
  const own = { catchUpFrom: null, reached: { avatarID: 'a', atMs: 50_000 } };
  const other = { catchUpFrom: null, reached: { avatarID: 'b', atMs: 50_000 } };

  expect([
    pickCatchUp(own, ctx.avatar, 110_000),
    pickCatchUp(own, ctx.avatar, 110_001)?.atMs,
    pickCatchUp(other, ctx.avatar, 110_000)?.atMs,
  ]).toStrictEqual([null, 50_000, 1000]);
});

test('it has nothing to catch up when the avatar plays nothing', () => {
  const ctx = setupTest();
  const idle = { ...ctx.avatar, play: { ...ctx.avatar.play, plan: null } };

  expect(pickCatchUp({ catchUpFrom: null, reached: null }, idle, 999_999)).toBeNull();
});
